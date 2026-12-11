import { Injectable } from '@nestjs/common';
import mjml2html from 'mjml';
import type { Digest } from '#src/reminders/reminder-digest.js';

export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
}

// Plates and vehicle names are typed by staff, so everything placed in markup is escaped.
function escape(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) => `&#${String(char.charCodeAt(0))};`,
  );
}

function digestSubject(total: number): string {
  return `Ignition: ${String(total)} ${total === 1 ? 'item needs' : 'items need'} renewal`;
}

function digestMjml({ total, groups }: Digest): string {
  const sections = groups
    .map(
      (group) => `
      <mj-text font-size="16px" font-weight="600" padding-top="24px">${escape(group.title)}</mj-text>
      ${group.lines
        .map(
          (line) => `
      <mj-text padding-top="4px">
        <a href="${escape(line.url)}" style="color:#14191B;font-weight:600">${escape(line.plate)}</a>
        ${escape(line.vehicle)}: ${escape(line.when)} (${escape(line.due)})
      </mj-text>`,
        )
        .join('')}`,
    )
    .join('');
  return `<mjml>
  <mj-head><mj-attributes><mj-all font-family="Arial, sans-serif" color="#14191B" font-size="14px" /></mj-attributes></mj-head>
  <mj-body background-color="#F5F6F6">
    <mj-section background-color="#FFFFFF" padding="24px">
      <mj-column>
        <mj-text font-size="20px" font-weight="600">${String(total)} ${total === 1 ? 'item needs' : 'items need'} renewal</mj-text>
        <mj-text color="#4A5357">Registration and insurance that are expiring soon or already expired.</mj-text>
        ${sections}
      </mj-column>
    </mj-section>
  </mj-body>
</mjml>`;
}

function digestText({ total, groups }: Digest): string {
  const lines = groups.flatMap((group) => [
    '',
    group.title,
    ...group.lines.map(
      (line) =>
        `- ${line.plate} ${line.vehicle}: ${line.when} (${line.due}) ${line.url}`,
    ),
  ]);
  return [
    `${String(total)} ${total === 1 ? 'item needs' : 'items need'} renewal`,
    ...lines,
  ].join('\n');
}

/** Renders emails from MJML, separate from the transport (ADR-0005). */
@Injectable()
export class MailTemplates {
  async renderDigest(digest: Digest): Promise<RenderedMail> {
    const { html, errors } = await mjml2html(digestMjml(digest), {
      validationLevel: 'strict',
    });
    if (errors.length)
      throw new Error('The reminder email template is invalid.');
    return {
      subject: digestSubject(digest.total),
      html,
      text: digestText(digest),
    };
  }
}
