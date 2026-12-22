import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import type { Prisma, PrismaClient } from '#src/generated/prisma/client.js';
import { FileOwnerRegistry } from './file-owner.registry.js';
import type { FileStorage } from './file-storage.js';
import { uploadBody } from './files.schemas.js';
import { FilesService } from './files.service.js';

const userId = randomUUID();
const ability = { can: () => true } as unknown as AppAbility;

function setup() {
  const create = vi.fn(({ data }: { data: Prisma.FileCreateInput }) => data);
  const findUnique = vi.fn();
  const client = { file: { create, findUnique }, $queryRaw: vi.fn() };
  const storage = {
    check: vi.fn(),
    open: vi.fn<FileStorage['open']>(),
    write: vi.fn<FileStorage['write']>(),
    remove: vi.fn(),
  };
  const owners = new FileOwnerRegistry();
  owners.register('COMPLIANCE_DOCUMENT', {
    canRead: vi.fn().mockResolvedValue(true),
    isReferenced: vi.fn().mockResolvedValue(false),
  });
  return {
    files: new FilesService(client as unknown as PrismaClient, storage, owners),
    tx: client as unknown as Prisma.TransactionClient,
    create,
    findUnique,
    storage,
  };
}

describe('compliance uploads', () => {
  it('validates the full filename before shortening the stored stem', async () => {
    const { files, storage, create } = setup();
    const buffer = await sharp({
      create: { width: 2, height: 2, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer();
    const input = uploadBody.parse({ category: 'LICENSE_IMAGE' });
    const stem = '🚚'.repeat(251);
    const wrong = {
      originalname: stem + '.png.pdf',
      buffer,
    } as Express.Multer.File;
    await expect(
      files.upload(input, wrong, { userId, ability }),
    ).rejects.toMatchObject({
      code: 'FILE_TYPE_NOT_ALLOWED',
    });
    expect(storage.write).not.toHaveBeenCalled();
    const valid = {
      originalname: 'folder/' + stem + 'extra.PNG',
      buffer,
    } as Express.Multer.File;
    await expect(
      files.upload(input, valid, { userId, ability }),
    ).resolves.toMatchObject({
      originalName: stem + '.PNG',
    });
    expect(create).toHaveBeenCalledOnce();
  });

  it.each([undefined, 'OTHER', '../INSURANCE', 'INSURANCE/../REGISTRATION'])(
    'rejects complianceType %s',
    (complianceType) => {
      expect(
        uploadBody.safeParse({
          category: 'COMPLIANCE_DOCUMENT',
          complianceType,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    [
      { category: 'COMPLIANCE_DOCUMENT', complianceType: 'INSURANCE' },
      'COMPLIANCE_DOCUMENT/INSURANCE',
    ],
    [
      { category: 'COMPLIANCE_DOCUMENT', complianceType: 'REGISTRATION' },
      'COMPLIANCE_DOCUMENT/REGISTRATION',
    ],
    [{ category: 'LICENSE_IMAGE' }, 'LICENSE_IMAGE'],
  ])(
    'writes the original and thumbnail under the expected directory',
    async (body, directory) => {
      const { files, create, storage } = setup();
      const bytes = await sharp({
        create: { width: 2, height: 2, channels: 3, background: '#ffffff' },
      })
        .png()
        .toBuffer();
      const file = {
        originalname: 'document.png',
        buffer: bytes,
      } as Express.Multer.File;
      const uploaded = await files.upload(uploadBody.parse(body), file, {
        userId,
        ability,
      });

      const [key] = storage.write.mock.calls[0];
      expect(key).toMatch(new RegExp(`^${directory}/[a-f0-9-]{36}$`));
      expect(storage.write).toHaveBeenNthCalledWith(1, key, bytes, 'image/png');
      expect(storage.write).toHaveBeenNthCalledWith(
        2,
        `${key}.jpg`,
        expect.any(Buffer),
        'image/jpeg',
      );
      expect(create.mock.calls[0][0].data).toMatchObject({
        storageKey: key,
        thumbnailKey: `${key}.jpg`,
      });
      expect(uploaded.hasThumbnail).toBe(true);
    },
  );

  it.each(['INSURANCE', 'REGISTRATION'] as const)(
    'requires a matching type when attaching %s',
    async (type) => {
      const { files, findUnique, tx } = setup();
      const id = randomUUID();
      findUnique.mockResolvedValue({
        category: 'COMPLIANCE_DOCUMENT',
        storageKey: `COMPLIANCE_DOCUMENT/${type}/${id}`,
        uploadedById: userId,
      });
      await expect(
        files.lockForAttachment(tx, id, 'COMPLIANCE_DOCUMENT', userId, type),
      ).resolves.toBeUndefined();
      const otherType = type === 'REGISTRATION' ? 'INSURANCE' : 'REGISTRATION';
      await expect(
        files.lockForAttachment(
          tx,
          id,
          'COMPLIANCE_DOCUMENT',
          userId,
          otherType,
        ),
      ).rejects.toThrow('Upload a document for this compliance type.');
    },
  );

  it.each(['COMPLIANCE_DOCUMENT', 'COMPLIANCE_DOCUMENT/REGISTRATION'])(
    'uses persisted keys for preview, download, and thumbnail under %s',
    async (directory) => {
      const { files, findUnique, storage } = setup();
      const id = randomUUID();
      const storageKey = `${directory}/${id}`;
      const thumbnailKey = `${storageKey}.jpg`;
      findUnique.mockResolvedValue({
        category: 'COMPLIANCE_DOCUMENT',
        storageKey,
        thumbnailKey,
        mimeType: 'image/png',
        originalName: 'document.png',
      });
      storage.open.mockResolvedValue(Readable.from([]));

      const preview = await files.download(id, false, ability, true);
      const download = await files.download(id, false, ability);
      const thumbnail = await files.download(id, true, ability);
      expect(preview.getHeaders()).toMatchObject({ type: 'image/png' });
      expect(download.getHeaders().disposition).toContain('attachment;');
      expect(thumbnail.getHeaders()).toMatchObject({ type: 'image/jpeg' });
      expect(storage.open.mock.calls).toEqual([
        [storageKey],
        [storageKey],
        [thumbnailKey],
      ]);
    },
  );
});
