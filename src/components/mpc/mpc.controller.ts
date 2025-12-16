import { Controller, Post, Get, Body, Param, HttpException, HttpStatus, UseFilters, UsePipes, ValidationPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBody } from '@nestjs/swagger';
import { MpcService } from './mpc.service';
import { GenerateAddressesDto, SignTransactionDto, SignDataDto, UsdtTransactionDto, ChainType } from '../../models/dtos/mpc.dto';
import { ApiResponseDto } from '../../models/dtos/response.dto';
import { GlobalExceptionFilter } from '../../filters/global-exception.filter';

@ApiTags('MPC')
@Controller('mpc')
@UseFilters(GlobalExceptionFilter)
export class MpcController {
  constructor(private readonly mpcService: MpcService) {}

  /**
   * Generate key shares on MPC nodes and return wallet addresses
   * This endpoint triggers distributed key generation across all MPC nodes
   */
  @Post('generate-addresses')
  @ApiOperation({ 
    summary: 'Generate MPC key shares and wallet addresses',
    description: 'Triggers distributed key generation on CGGMP21 nodes and returns Ethereum and Bitcoin addresses'
  })
  @ApiBody({ type: GenerateAddressesDto })
  @ApiResponse({ 
    status: 200, 
    description: 'Addresses generated successfully',
    type: ApiResponseDto
  })
  @ApiResponse({ 
    status: 400, 
    description: 'Bad request - Invalid input parameters',
    type: ApiResponseDto
  })
  @ApiResponse({ 
    status: 500, 
    description: 'Internal server error - Key generation or address generation failed',
    type: ApiResponseDto
  })
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async generateAddresses(@Body() generateAddressesDto: GenerateAddressesDto): Promise<ApiResponseDto> {
    const { user_id, wallet_id, threshold, total_parties } = generateAddressesDto;

    // Validate threshold
    if (threshold > total_parties) {
      throw new HttpException(
        'Threshold cannot be greater than total_parties',
        HttpStatus.BAD_REQUEST,
      );
    }

    if (threshold < 1) {
      throw new HttpException(
        'Threshold must be at least 1',
        HttpStatus.BAD_REQUEST,
      );
    }

    const result = await this.mpcService.generateAddresses(user_id, wallet_id, threshold, total_parties);
    return ApiResponseDto.success('Addresses generated successfully', result.data);
  }

  /**
   * Get public key and addresses for a user's wallet
   */
  @Get('key/:user_id/:wallet_id')
  @ApiOperation({ 
    summary: 'Get MPC key details',
    description: 'Retrieve public key and generated addresses for a specific user wallet'
  })
  @ApiResponse({ 
    status: 200, 
    description: 'MPC key retrieved successfully',
    type: ApiResponseDto
  })
  @ApiResponse({ 
    status: 404, 
    description: 'MPC key not found',
    type: ApiResponseDto
  })
  async getMpcKey(
    @Param('user_id') userId: string,
    @Param('wallet_id') walletId: string,
  ): Promise<ApiResponseDto> {
    const mpcKey = await this.mpcService.getMpcKey(userId, walletId);
    
    if (!mpcKey) {
      throw new HttpException(
        'MPC key not found',
        HttpStatus.NOT_FOUND,
      );
    }

    return ApiResponseDto.success('MPC key retrieved successfully', mpcKey);
  }

  /**
   * Get all MPC keys for a user
   */
  @Get('keys/:user_id')
  @ApiOperation({ 
    summary: 'Get all MPC keys for a user',
    description: 'Retrieve all wallets and their addresses for a specific user'
  })
  @ApiResponse({ 
    status: 200, 
    description: 'MPC keys retrieved successfully',
    type: ApiResponseDto
  })
  async getAllMpcKeys(@Param('user_id') userId: string): Promise<ApiResponseDto> {
    const mpcKeys = await this.mpcService.getAllMpcKeys(userId);
    return ApiResponseDto.success('MPC keys retrieved successfully', mpcKeys);
  }

  /**
   * Sign transaction using distributed MPC signing
   */
  @Post('sign-transaction')
  @ApiOperation({ 
    summary: 'Sign transaction using MPC threshold signing',
    description: 'Signs Ethereum or Bitcoin transactions using distributed threshold signatures across MPC nodes'
  })
  @ApiBody({ type: SignTransactionDto })
  @ApiResponse({ 
    status: 200, 
    description: 'Transaction signed successfully',
    type: ApiResponseDto
  })
  @ApiResponse({ 
    status: 400, 
    description: 'Bad request - Invalid transaction data or missing wallet',
    type: ApiResponseDto
  })
  @ApiResponse({ 
    status: 404, 
    description: 'Wallet not found - Generate addresses first',
    type: ApiResponseDto
  })
  @ApiResponse({ 
    status: 500, 
    description: 'Internal server error - Signing failed',
    type: ApiResponseDto
  })
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async signTransaction(@Body() signTransactionDto: SignTransactionDto): Promise<ApiResponseDto> {
    const { user_id, wallet_id, chain, ethereumTransaction, bitcoinTransaction } = signTransactionDto;

    // Validate chain-specific transaction data
    if (chain === ChainType.ETHEREUM) {
      if (!ethereumTransaction) {
        throw new HttpException(
          'Ethereum transaction data is required when chain is ethereum',
          HttpStatus.BAD_REQUEST,
        );
      }

      const result = await this.mpcService.signEthereumTransaction(
        user_id,
        wallet_id,
        ethereumTransaction
      );
      return ApiResponseDto.success('Ethereum transaction signed successfully', result.data);
    }

    if (chain === ChainType.BITCOIN) {
      if (!bitcoinTransaction) {
        throw new HttpException(
          'Bitcoin transaction data is required when chain is bitcoin',
          HttpStatus.BAD_REQUEST,
        );
      }

      const result = await this.mpcService.signBitcoinTransaction(
        user_id,
        wallet_id,
        bitcoinTransaction
      );
      return ApiResponseDto.success('Bitcoin transaction signed successfully', result.data);
    }

    throw new HttpException(
      'Invalid chain type',
      HttpStatus.BAD_REQUEST,
    );
  }

  /**
   * Sign arbitrary data using distributed MPC signing
   */
  @Post('sign-data')
  @ApiOperation({ 
    summary: 'Sign arbitrary data using MPC threshold signing',
    description: 'Signs any data (hex string or raw text) using distributed threshold signatures across MPC nodes'
  })
  @ApiBody({ type: SignDataDto })
  @ApiResponse({ 
    status: 200, 
    description: 'Data signed successfully',
    type: ApiResponseDto
  })
  @ApiResponse({ 
    status: 400, 
    description: 'Bad request - Invalid data format or missing wallet',
    type: ApiResponseDto
  })
  @ApiResponse({ 
    status: 404, 
    description: 'Wallet not found - Generate addresses first',
    type: ApiResponseDto
  })
  @ApiResponse({ 
    status: 500, 
    description: 'Internal server error - Signing failed',
    type: ApiResponseDto
  })
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async signData(@Body() signDataDto: SignDataDto): Promise<ApiResponseDto> {
    const { user_id, wallet_id, data_to_sign, description } = signDataDto;

    const result = await this.mpcService.signData(
      user_id,
      wallet_id,
      data_to_sign,
      description
    );
    
    return ApiResponseDto.success('Data signed successfully', result.data);
  }

  /**
   * Sign USDT transaction using distributed MPC signing
   */
  @Post('sign-usdt')
  @ApiOperation({ 
    summary: 'Sign USDT transaction using MPC threshold signing',
    description: 'Signs USDT (ERC-20) token transfer transactions using distributed threshold signatures across MPC nodes'
  })
  @ApiBody({ type: UsdtTransactionDto })
  @ApiResponse({ 
    status: 200, 
    description: 'USDT transaction signed successfully',
    type: ApiResponseDto
  })
  @ApiResponse({ 
    status: 400, 
    description: 'Bad request - Invalid transaction data or missing wallet',
    type: ApiResponseDto
  })
  @ApiResponse({ 
    status: 404, 
    description: 'Wallet not found - Generate addresses first',
    type: ApiResponseDto
  })
  @ApiResponse({ 
    status: 500, 
    description: 'Internal server error - Signing failed',
    type: ApiResponseDto
  })
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async signUsdtTransaction(@Body() usdtTransactionDto: UsdtTransactionDto): Promise<ApiResponseDto> {
    const result = await this.mpcService.signUsdtTransaction(usdtTransactionDto);
    return ApiResponseDto.success('USDT transaction signed successfully', result.data);
  }

  /**
   * Get transaction by ID
   */
  @Get('transaction/:transaction_id')
  @ApiOperation({ 
    summary: 'Get transaction details',
    description: 'Retrieve details of a specific transaction by ID'
  })
  @ApiResponse({ 
    status: 200, 
    description: 'Transaction retrieved successfully',
    type: ApiResponseDto
  })
  @ApiResponse({ 
    status: 404, 
    description: 'Transaction not found',
    type: ApiResponseDto
  })
  async getTransaction(@Param('transaction_id') transactionId: string): Promise<ApiResponseDto> {
    const transaction = await this.mpcService.getTransaction(parseInt(transactionId));
    
    if (!transaction) {
      throw new HttpException(
        'Transaction not found',
        HttpStatus.NOT_FOUND,
      );
    }

    return ApiResponseDto.success('Transaction retrieved successfully', transaction);
  }

  /**
   * Get all transactions for a user
   */
  @Get('transactions/:user_id')
  @ApiOperation({ 
    summary: 'Get all transactions for a user',
    description: 'Retrieve all transactions for a specific user across all wallets'
  })
  @ApiResponse({ 
    status: 200, 
    description: 'Transactions retrieved successfully',
    type: ApiResponseDto
  })
  async getUserTransactions(@Param('user_id') userId: string): Promise<ApiResponseDto> {
    const transactions = await this.mpcService.getUserTransactions(userId);
    return ApiResponseDto.success('Transactions retrieved successfully', transactions);
  }

  /**
   * Get all transactions for a specific wallet
   */
  @Get('transactions/:user_id/:wallet_id')
  @ApiOperation({ 
    summary: 'Get all transactions for a wallet',
    description: 'Retrieve all transactions for a specific user wallet'
  })
  @ApiResponse({ 
    status: 200, 
    description: 'Wallet transactions retrieved successfully',
    type: ApiResponseDto
  })
  async getWalletTransactions(
    @Param('user_id') userId: string,
    @Param('wallet_id') walletId: string,
  ): Promise<ApiResponseDto> {
    const transactions = await this.mpcService.getWalletTransactions(userId, walletId);
    return ApiResponseDto.success('Wallet transactions retrieved successfully', transactions);
  }

  /**
   * Health check endpoint for MPC nodes
   */
  @Get('nodes/health')
  @ApiOperation({ 
    summary: 'Check MPC nodes health status',
    description: 'Verify that all MPC nodes are running and accessible'
  })
  @ApiResponse({ 
    status: 200, 
    description: 'Node health status retrieved',
    type: ApiResponseDto
  })
  async checkNodesHealth(): Promise<ApiResponseDto> {
    const health = await this.mpcService.checkNodesHealth();
    return ApiResponseDto.success('Node health check completed', health);
  }
}
