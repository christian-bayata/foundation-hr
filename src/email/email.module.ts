import { Module } from '@nestjs/common';
import { EmailAssetsController } from './email-assets.controller';
import { EmailService } from './email.service';
import { HttpModule } from '@nestjs/axios';

@Module({
  imports: [HttpModule],
  controllers: [EmailAssetsController],
  providers: [EmailService],
  exports: [EmailService],
})
export class EmailModule {}
