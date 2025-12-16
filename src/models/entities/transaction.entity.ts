import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { MpcKey } from './mpc-key.entity';

@Entity({ name: 'transactions' })
export class Transaction {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Column({ name: 'user_id', type: 'varchar', length: 255 })
  userId: string;

  @Column({ name: 'wallet_id', type: 'varchar', length: 255 })
  walletId: string;

  @Column({ name: 'session_id', type: 'varchar', length: 255 })
  sessionId: string;

  @Column({ name: 'chain', type: 'varchar', length: 50 })
  chain: string;

  @Column({ name: 'from_address', type: 'varchar', length: 255 })
  fromAddress: string;

  @Column({ name: 'to_address', type: 'varchar', length: 255 })
  toAddress: string;

  @Column({ name: 'amount', type: 'varchar', length: 255 })
  amount: string;

  @Column({ name: 'transaction_hash', type: 'varchar', length: 255 })
  transactionHash: string;

  @Column({ name: 'signed_transaction', type: 'text' })
  signedTransaction: string;

  @Column({ name: 'signature_r', type: 'varchar', length: 255 })
  signatureR: string;

  @Column({ name: 'signature_s', type: 'varchar', length: 255 })
  signatureS: string;

  @Column({ name: 'signature_v', type: 'int', nullable: true })
  signatureV?: number;

  @Column({
    name: 'status',
    type: 'enum',
    enum: ['signed', 'broadcasted', 'confirmed', 'failed'],
    default: 'signed',
  })
  status: 'signed' | 'broadcasted' | 'confirmed' | 'failed';

  @Column({ name: 'blockchain_tx_hash', type: 'varchar', length: 255, nullable: true })
  blockchainTxHash?: string;

  @Column({ name: 'gas_limit', type: 'varchar', length: 255, nullable: true })
  gasLimit?: string;

  @Column({ name: 'gas_price', type: 'varchar', length: 255, nullable: true })
  gasPrice?: string;

  @Column({ name: 'nonce', type: 'int', nullable: true })
  nonce?: number;

  @Column({ name: 'chain_id', type: 'int', nullable: true })
  chainId?: number;

  @Column({ name: 'fee_rate', type: 'int', nullable: true })
  feeRate?: number;

  @Column({ name: 'transaction_data', type: 'json', nullable: true })
  transactionData?: any;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @ManyToOne(() => MpcKey)
  @JoinColumn([
    { name: 'user_id', referencedColumnName: 'user_id' },
    { name: 'wallet_id', referencedColumnName: 'walletId' }
  ])
  mpcKey: MpcKey;
}