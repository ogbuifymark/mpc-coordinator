import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { APP_FILTER } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { configService } from './scripts/config.service';
import { MpcModule } from './components/mpc/mpc.module';
import { GlobalExceptionFilter } from './filters/global-exception.filter';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    // Default connection for public keys (separate from private key share databases)
    TypeOrmModule.forRoot(configService.getTypeOrmConfig()),
    // MPC node connections (for legacy coordinator - private key access)

    // Secure coordinator (uses public keys only - RECOMMENDED)
    MpcModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
  ],
})
export class AppModule {}
