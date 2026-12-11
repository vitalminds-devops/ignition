import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { JOB_TIME_ZONE, JobRunsService } from '#src/jobs/job-runs.service.js';
import { FilesService } from './files.service.js';

@Injectable()
export class OrphanUploadCleanupJob {
  constructor(
    private readonly runs: JobRunsService,
    private readonly files: FilesService,
  ) {}

  @Cron('0 30 3 * * *', {
    name: 'orphan-upload-cleanup',
    timeZone: JOB_TIME_ZONE,
  })
  run(now = new Date()) {
    return this.runs.runOnce(
      'orphan-upload-cleanup',
      async () => {
        await this.files.removeOrphans(now);
        return 'DONE';
      },
      now,
    );
  }
}
