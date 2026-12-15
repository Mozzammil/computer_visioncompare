import {
  BadGatewayException,
  BadRequestException,
  Controller,
  Post,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { config } from './config.js';

type Uploaded = { buffer: Buffer; originalname: string; mimetype: string; size: number };

@ApiTags('Comparisons')
@Controller('comparisons')
export class ComparisonController {
  private async forward(path: string, reference: Uploaded, candidate: Uploaded, extra?: Record<string, string>) {
    const form = new FormData();
    form.append('reference', new Blob([new Uint8Array(reference.buffer)], { type: reference.mimetype }), reference.originalname);
    form.append('candidate', new Blob([new Uint8Array(candidate.buffer)], { type: candidate.mimetype }), candidate.originalname);
    for (const [key, value] of Object.entries(extra ?? {})) form.append(key, value);

    let result: Response;
    try {
      result = await fetch(`${config.visionEngineUrl}${path}`, { method: 'POST', body: form });
    } catch {
      throw new BadGatewayException('Vision engine is unavailable');
    }
    const payload = await result.json().catch(() => ({ detail: 'Invalid response from vision engine' }));
    if (!result.ok) {
      throw new BadRequestException(payload.detail ?? 'Comparison failed');
    }
    return payload;
  }

  @Post('images')
  @ApiOperation({ summary: 'Compare two images' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileFieldsInterceptor([
    { name: 'reference', maxCount: 1 },
    { name: 'candidate', maxCount: 1 },
  ], {
    storage: memoryStorage(),
    limits: { fileSize: config.maxUploadBytes, files: 2 },
  }))
  compareImages(@UploadedFiles() files: { reference?: Uploaded[]; candidate?: Uploaded[] }) {
    const reference = files.reference?.[0];
    const candidate = files.candidate?.[0];
    if (!reference || !candidate) throw new BadRequestException('Both reference and candidate files are required');
    return this.forward('/v1/compare/images', reference, candidate);
  }

  @Post('videos')
  @ApiOperation({ summary: 'Compare two videos using uniformly sampled frames' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileFieldsInterceptor([
    { name: 'reference', maxCount: 1 },
    { name: 'candidate', maxCount: 1 },
  ], {
    storage: memoryStorage(),
    limits: { fileSize: config.maxUploadBytes, files: 2 },
  }))
  compareVideos(@UploadedFiles() files: { reference?: Uploaded[]; candidate?: Uploaded[] }) {
    const reference = files.reference?.[0];
    const candidate = files.candidate?.[0];
    if (!reference || !candidate) throw new BadRequestException('Both reference and candidate files are required');
    return this.forward('/v1/compare/videos', reference, candidate, { sample_count: '8' });
  }
}
