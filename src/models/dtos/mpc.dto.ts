import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNumber, IsPositive, Min, Max, IsEnum, IsOptional, IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class GenerateAddressesDto {
  @ApiProperty({ 
    description: 'User identifier', 
    example: 'user_001',
    minLength: 1
  })
  @IsString()
  user_id: string;

  @ApiProperty({ 
    description: 'Wallet identifier', 
    example: 'wallet_001',
    minLength: 1
  })
  @IsString()
  wallet_id: string;

  @ApiProperty({ 
    description: 'MPC threshold (minimum number of parties required to sign)', 
    example: 2,
    minimum: 1
  })
  @IsNumber()
  @IsPositive()
  @Min(1)
  threshold: number;

  @ApiProperty({ 
    description: 'Total number of MPC parties', 
    example: 3,
    minimum: 2,
    maximum: 10
  })
  @IsNumber()
  @IsPositive()
  @Min(2)
  @Max(10)
  total_parties: number;
}

export enum ChainType {
  ETHEREUM = 'ethereum',
  BITCOIN = 'bitcoin'
}

export class EthereumTransactionDto {
  @ApiProperty({ 
    description: 'Recipient address', 
    example: '0x742d35Cc6aB068B2C9e8e8b8e8e8b8e8e8b8e8b8'
  })
  @IsString()
  to: string;

  @ApiProperty({ 
    description: 'Amount in Wei (for ETH) or token units', 
    example: '1000000000000000000'
  })
  @IsString()
  value: string;

  @ApiProperty({ 
    description: 'Gas limit', 
    example: '21000'
  })
  @IsString()
  gasLimit: string;

  @ApiProperty({ 
    description: 'Gas price in Wei', 
    example: '20000000000'
  })
  @IsString()
  gasPrice: string;

  @ApiProperty({ 
    description: 'Transaction nonce', 
    example: '0'
  })
  @IsNumber()
  nonce: number;

  @ApiProperty({ 
    description: 'Chain ID (1 for mainnet, 11155111 for sepolia)', 
    example: 11155111
  })
  @IsNumber()
  chainId: number;

  @ApiProperty({ 
    description: 'Transaction data (optional)', 
    example: '0x',
    required: false
  })
  @IsOptional()
  @IsString()
  data?: string;
}

export class BitcoinUTXODto {
  @ApiProperty({ 
    description: 'Transaction hash', 
    example: 'a1b2c3d4e5f6...'
  })
  @IsString()
  txid: string;

  @ApiProperty({ 
    description: 'Output index', 
    example: 0
  })
  @IsNumber()
  vout: number;

  @ApiProperty({ 
    description: 'Amount in satoshis', 
    example: 100000000
  })
  @IsNumber()
  value: number;

  @ApiProperty({ 
    description: 'Script public key hex', 
    example: '76a914...'
  })
  @IsString()
  scriptPubKey: string;
}

export class BitcoinOutputDto {
  @ApiProperty({ 
    description: 'Recipient address', 
    example: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'
  })
  @IsString()
  address: string;

  @ApiProperty({ 
    description: 'Amount in satoshis', 
    example: 50000000
  })
  @IsNumber()
  value: number;
}

export class BitcoinTransactionDto {
  @ApiProperty({ 
    description: 'Input UTXOs', 
    type: [BitcoinUTXODto]
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BitcoinUTXODto)
  inputs: BitcoinUTXODto[];

  @ApiProperty({ 
    description: 'Output addresses and amounts', 
    type: [BitcoinOutputDto]
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BitcoinOutputDto)
  outputs: BitcoinOutputDto[];

  @ApiProperty({ 
    description: 'Fee rate in satoshis per byte', 
    example: 10
  })
  @IsNumber()
  feeRate: number;
}

export class SignTransactionDto {
  @ApiProperty({ 
    description: 'User identifier', 
    example: 'user_001'
  })
  @IsString()
  user_id: string;

  @ApiProperty({ 
    description: 'Wallet identifier', 
    example: 'wallet_001'
  })
  @IsString()
  wallet_id: string;

  @ApiProperty({ 
    description: 'Blockchain type', 
    enum: ChainType,
    example: ChainType.ETHEREUM
  })
  @IsEnum(ChainType)
  chain: ChainType;

  @ApiProperty({ 
    description: 'Ethereum transaction details (required if chain is ethereum)', 
    type: EthereumTransactionDto,
    required: false
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => EthereumTransactionDto)
  ethereumTransaction?: EthereumTransactionDto;

  @ApiProperty({ 
    description: 'Bitcoin transaction details (required if chain is bitcoin)', 
    type: BitcoinTransactionDto,
    required: false
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => BitcoinTransactionDto)
  bitcoinTransaction?: BitcoinTransactionDto;
}

export class SignDataDto {
  @ApiProperty({ 
    description: 'User identifier', 
    example: 'user_001'
  })
  @IsString()
  user_id: string;

  @ApiProperty({ 
    description: 'Wallet identifier', 
    example: 'wallet_001'
  })
  @IsString()
  wallet_id: string;

  @ApiProperty({ 
    description: 'Data to be signed (any string - will be converted to hex)', 
    example: 'Hello, World!'
  })
  @IsString()
  data_to_sign: string;

  @ApiProperty({ 
    description: 'Optional description of what is being signed', 
    example: 'Ethereum transaction',
    required: false
  })
  @IsOptional()
  @IsString()
  description?: string;
}

export class UsdtTransactionDto {
  @ApiProperty({ 
    description: 'User identifier', 
    example: 'user_001'
  })
  @IsString()
  user_id: string;

  @ApiProperty({ 
    description: 'Wallet identifier', 
    example: 'wallet_001'
  })
  @IsString()
  wallet_id: string;

  @ApiProperty({ 
    description: 'Sender address (from) - must match the MPC wallet address', 
    example: '0xB2E420d2bA37eE6c28d3C727A8040d3c29351bd8'
  })
  @IsString()
  from: string;

  @ApiProperty({ 
    description: 'Recipient address (to)', 
    example: '0x742d35Cc6aB068B2C9e8e8b8e8e8b8e8e8b8e8b8'
  })
  @IsString()
  to: string;

  @ApiProperty({ 
    description: 'Amount in USDT (will be converted to token units)', 
    example: '2.0'
  })
  @IsString()
  amount: string;

  @ApiProperty({ 
    description: 'USDT contract address', 
    example: '0x26E490d30e73c36800788DC6d6315946C4BbEa24',
    default: '0x26E490d30e73c36800788DC6d6315946C4BbEa24'
  })
  @IsOptional()
  @IsString()
  contractAddress?: string;

  @ApiProperty({ 
    description: 'Gas limit for the transaction', 
    example: '60000',
    default: '60000'
  })
  @IsOptional()
  @IsString()
  gasLimit?: string;

  @ApiProperty({ 
    description: 'Gas price in Wei', 
    example: '20000000000'
  })
  @IsString()
  gasPrice: string;

  @ApiProperty({ 
    description: 'Transaction nonce (optional - will be fetched if not provided)', 
    example: 0,
    required: false
  })
  @IsOptional()
  @IsNumber()
  nonce?: number;

  @ApiProperty({ 
    description: 'Chain ID (1 for mainnet, 11155111 for sepolia, 42421 for Asset Chain)', 
    example: 42421
  })
  @IsNumber()
  chainId: number;

  @ApiProperty({ 
    description: 'Whether to automatically broadcast the transaction to the blockchain', 
    example: true,
    default: true
  })
  @IsOptional()
  autoBroadcast?: boolean;
}
