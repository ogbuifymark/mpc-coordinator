import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MpcKey } from '../../models/entities/mpc-key.entity';
import { Transaction } from '../../models/entities/transaction.entity';
import { MpcController } from './mpc.controller';
import { MpcService } from './mpc.service';

@Module({
  imports: [TypeOrmModule.forFeature([MpcKey, Transaction])],
  controllers: [MpcController],
  providers: [MpcService],
  exports: [MpcService],
})
export class MpcModule {}
