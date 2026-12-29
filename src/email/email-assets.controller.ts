import {
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  StreamableFile,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { createReadStream, readdirSync } from 'fs';
import { join } from 'path';

const FOLDER = join(__dirname, 'assets');

/**
 * The pictures inside emails. Public, because mail programs load them without
 * logging in, and not rate limited, because Gmail loads them for everyone from
 * a few addresses.
 */
@SkipThrottle()
@Controller('email-assets')
export class EmailAssetsController {
  /** Only these names are served, so a path can never reach another file. */
  private readonly files = new Set(
    readdirSync(FOLDER).filter((name) => name.endsWith('.png')),
  );

  @Get(':file')
  @Header('Content-Type', 'image/png')
  @Header('Cache-Control', 'public, max-age=604800')
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  picture(@Param('file') file: string): StreamableFile {
    if (!this.files.has(file)) throw new NotFoundException('Picture not found');
    return new StreamableFile(createReadStream(join(FOLDER, file)));
  }
}
