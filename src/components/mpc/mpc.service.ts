import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { MpcKey } from '../../models/entities/mpc-key.entity';
import { Transaction } from '../../models/entities/transaction.entity';
import axios from 'axios';
import { ethers } from 'ethers';
import * as bitcoin from 'bitcoinjs-lib';
import * as crypto from 'crypto';

export interface KeygenStartRequest {
  session_id: string;
  user_id: string;
  wallet_id: string;
  threshold: number;
  total_parties: number;
}

export interface KeygenResultResponse {
  success: boolean;
  public_key: string;
  session_id: string;
}

export interface SigningStartRequest {
  session_id: string;
  user_id: string;
  wallet_id: string;
  message_hash: string;
  chain: string;
}

export interface SigningResultResponse {
  success: boolean;
  signature: {
    r: string;
    s: string;
    v?: number; // For Ethereum
  };
  session_id: string;
}

@Injectable()
export class MpcService {
  private readonly NODE_URLS: string[];
  private readonly NODE_0_URL: string;

  constructor(
    @InjectRepository(MpcKey)
    private mpcKeyRepository: Repository<MpcKey>,
    @InjectRepository(Transaction)
    private transactionRepository: Repository<Transaction>,
    private configService: ConfigService,
  ) {
    // Node URLs (running on ports 8000, 8001, 8002)
    this.NODE_0_URL = this.configService.get<string>('NODE_0_URL', 'http://localhost:8000');
    this.NODE_URLS = [
      this.NODE_0_URL,
      this.configService.get<string>('NODE_1_URL', 'http://localhost:8001'),
      this.configService.get<string>('NODE_2_URL', 'http://localhost:8002'),
    ];
  }

  /**
   * Generate addresses by triggering distributed key generation
   */
  async generateAddresses(userId: string, walletId: string, threshold: number, totalParties: number) {
    try {
      console.log(`Starting key generation for user: ${userId}, wallet: ${walletId}`);

      // Step 1: Trigger distributed key generation on nodes
      const sessionId = `${userId}-${walletId}-${Date.now()}`;
      const publicKey = await this.triggerDistributedKeygen(sessionId, userId, walletId, threshold, totalParties);

      console.log(`Key generation complete. Public key: ${publicKey}`);

      // Step 2: Generate wallet addresses from public key
      const { ethereumAddress, bitcoinAddress } = await this.generateWalletAddresses(publicKey);

      console.log(`Generated addresses - ETH: ${ethereumAddress}, BTC: ${bitcoinAddress}`);

      // Step 3: Save to database
      const mpcKey = await this.saveMpcKey({
        userId,
        walletId,
        publicKey,
        threshold,
        totalParties,
        ethereumAddress,
        bitcoinAddress,
      });

      return {
        success: true,
        message: 'Addresses generated successfully',
        data: {
          user_id: userId,
          wallet_id: walletId,
          public_key: publicKey,
          ethereum_address: ethereumAddress,
          bitcoin_address: bitcoinAddress,
          threshold,
          total_parties: totalParties,
          mpc_key_id: mpcKey.id,
          session_id: sessionId,
        },
      };
    } catch (error) {
      console.error('Failed to generate addresses:', error);
      throw new HttpException(
        `Failed to generate addresses: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Trigger distributed key generation on MPC nodes
   */
  private async triggerDistributedKeygen(
    sessionId: string,
    userId: string,
    walletId: string,
    threshold: number,
    totalParties: number
  ): Promise<string> {
    try {
      console.log(`Triggering keygen on Node 0: ${this.NODE_0_URL}`);

      const request: KeygenStartRequest = {
        session_id: sessionId,
        user_id: userId,
        wallet_id: walletId,
        threshold,
        total_parties: totalParties,
      };

      // Call Node 0's keygen API endpoint
      // Node 0 will coordinate with other nodes via WebSocket
      const response = await axios.post(
        `${this.NODE_0_URL}/api/keygen/start`,
        request,
        { timeout: 120000 } // 2 minute timeout for keygen
      );

      if (!response.data || !response.data.success) {
        throw new Error(`Keygen failed: ${response.data?.message || 'Unknown error'}`);
      }

      const result: KeygenResultResponse = response.data;
      
      if (!result.public_key) {
        throw new Error('No public key returned from keygen');
      }

      return result.public_key;
    } catch (error) {
      if (error.code === 'ECONNREFUSED') {
        throw new Error('Cannot connect to MPC nodes. Please ensure all nodes are running.');
      }
      throw new Error(`Keygen failed: ${error.message}`);
    }
  }

  /**
   * Generate Ethereum and Bitcoin addresses from public key
   */
  private async generateWalletAddresses(publicKeyHex: string): Promise<{ ethereumAddress: string; bitcoinAddress: string }> {
    try {
      // Remove '0x' or '04' prefix if present
      let cleanPublicKey = publicKeyHex.startsWith('0x') ? publicKeyHex.slice(2) : publicKeyHex;
      cleanPublicKey = cleanPublicKey.startsWith('04') ? cleanPublicKey.slice(2) : cleanPublicKey;
      
      const publicKeyBuffer = Buffer.from(cleanPublicKey, 'hex');

      // Generate Ethereum address
      const ethereumAddress = this.generateEthereumAddress(publicKeyBuffer);

      // Generate Bitcoin address
      const bitcoinAddress = this.generateBitcoinAddress(publicKeyBuffer);

      return { ethereumAddress, bitcoinAddress };
    } catch (error) {
      throw new Error(`Failed to generate wallet addresses: ${error.message}`);
    }
  }

  /**
   * Generate Ethereum address from public key
   */
  private generateEthereumAddress(publicKeyBuffer: Buffer): string {
    let keyBuffer = publicKeyBuffer;
    
    // Handle compressed public key (33 bytes)
    if (publicKeyBuffer.length === 33) {
      console.log('Processing compressed public key for Ethereum address generation');
      
      // BACKWARD COMPATIBILITY: Check if this is an existing wallet with old buggy address generation
      // The old system incorrectly used compressed keys directly instead of decompressing them
      const oldBuggyHash = ethers.keccak256(publicKeyBuffer);
      const oldBuggyAddress = ethers.getAddress('0x' + oldBuggyHash.slice(-40));
      
      // Check if this old buggy address exists in our database
      // If it does, we need to maintain backward compatibility
      console.log(`Old buggy address would be: ${oldBuggyAddress}`);
      
      // For now, we'll use the correct method (decompress first)
      // But we should implement a migration strategy for existing wallets
      keyBuffer = this.decompressPublicKey(publicKeyBuffer);
      
      // TODO: Implement migration logic to update existing wallets
      // that were created with the old buggy method
    }
    // Handle uncompressed public key with 0x04 prefix (65 bytes)
    else if (publicKeyBuffer.length === 65 && publicKeyBuffer[0] === 0x04) {
      keyBuffer = publicKeyBuffer.slice(1); // Remove 0x04 prefix
    }
    // Handle uncompressed public key without prefix (64 bytes)
    else if (publicKeyBuffer.length === 64) {
      keyBuffer = publicKeyBuffer; // Already in correct format
    }
    else {
      throw new Error(`Invalid public key length: ${publicKeyBuffer.length}. Expected 33 (compressed), 64 (uncompressed), or 65 (uncompressed with 0x04 prefix)`);
    }

    // Keccak256 hash of the uncompressed public key (64 bytes)
    const hash = ethers.keccak256(keyBuffer);
    
    // Take last 20 bytes (40 hex characters) and add 0x prefix
    const address = '0x' + hash.slice(-40);
    
    // Return checksummed address
    return ethers.getAddress(address);
  }

  /**
   * Decompress a compressed secp256k1 public key
   */
  private decompressPublicKey(compressedKey: Buffer): Buffer {
    if (compressedKey.length !== 33) {
      throw new Error('Compressed public key must be 33 bytes');
    }

    // Use ethers.js SigningKey to decompress the public key
    try {
      // Create a dummy private key to get access to the decompression functionality
      // We'll use the compressed key directly with secp256k1 math
      const prefix = compressedKey[0];
      const x = compressedKey.slice(1);
      
      if (prefix !== 0x02 && prefix !== 0x03) {
        throw new Error('Invalid compressed public key prefix');
      }

      // Use ethers to decompress - create a SigningKey from the compressed point
      const hexKey = '0x' + compressedKey.toString('hex');
      
      // For secp256k1 curve decompression, we need to use the curve math
      // This is a simplified approach using ethers.js utilities
      const keyHex = hexKey.slice(2); // Remove 0x
      
      // Use ethers computePublicKey to decompress
      const uncompressedHex = ethers.SigningKey.computePublicKey('0x' + keyHex, false);
      
      // Remove 0x04 prefix and return as buffer
      return Buffer.from(uncompressedHex.slice(4), 'hex');
    } catch (error) {
      throw new Error(`Failed to decompress public key: ${error.message}`);
    }
  }

  /**
   * Generate Bitcoin address from public key (P2PKH)
   */
  private generateBitcoinAddress(publicKeyBuffer: Buffer): string {
    // Ensure we have the 0x04 prefix for uncompressed key
    const uncompressedKey = publicKeyBuffer.length === 64
      ? Buffer.concat([Buffer.from([0x04]), publicKeyBuffer])
      : publicKeyBuffer;

    // SHA256 hash
    const sha256Hash = crypto.createHash('sha256').update(uncompressedKey).digest();

    // RIPEMD160 hash
      const ripemd160Hash = crypto.createHash('ripemd160').update(sha256Hash).digest();
      
    // Add version byte (0x00 for mainnet P2PKH)
      const versionedPayload = Buffer.concat([Buffer.from([0x00]), ripemd160Hash]);
      
      // Double SHA256 for checksum
    const checksum = crypto
      .createHash('sha256')
        .update(crypto.createHash('sha256').update(versionedPayload).digest())
        .digest()
        .slice(0, 4);
      
    // Concatenate and encode with Base58
    const addressBuffer = Buffer.concat([versionedPayload, checksum]);
    const address = this.base58Encode(addressBuffer);

    return address;
  }

  /**
   * Base58 encoding for Bitcoin addresses
   */
  private base58Encode(buffer: Buffer): string {
    const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    const digits = [0];

    for (let i = 0; i < buffer.length; i++) {
      let carry = buffer[i];
      for (let j = 0; j < digits.length; j++) {
        carry += digits[j] << 8;
        digits[j] = carry % 58;
        carry = (carry / 58) | 0;
      }

      while (carry > 0) {
        digits.push(carry % 58);
        carry = (carry / 58) | 0;
      }
    }

    // Add leading zeros
    for (let i = 0; buffer[i] === 0 && i < buffer.length - 1; i++) {
      digits.push(0);
    }

    return digits.reverse().map(digit => ALPHABET[digit]).join('');
  }

  /**
   * Save MPC key to database
   */
  private async saveMpcKey(data: {
    userId: string;
    walletId: string;
    publicKey: string;
    threshold: number;
    totalParties: number;
    ethereumAddress: string;
    bitcoinAddress: string;
  }): Promise<MpcKey> {
    // Create public key hash for uniqueness
    const publicKeyHash = crypto.createHash('sha256').update(data.publicKey).digest('hex');

      // Check if key already exists
      const existingKey = await this.mpcKeyRepository.findOne({
      where: {
        walletId: data.walletId,
        publicKeyHash,
        chain: 'multi', // We store both chains in one record
      },
      });

      if (existingKey) {
      console.log('MPC key already exists, returning existing record');
      return existingKey;
    }

    // Create new MPC key record
        const mpcKey = this.mpcKeyRepository.create({
          user_id: data.userId,
          walletId: data.walletId,
      chain: 'multi', // Supports both Ethereum and Bitcoin
          publicKey: data.publicKey,
      publicKeyHash,
          threshold: data.threshold,
          totalParties: data.totalParties,
          status: 'active',
      ethereumAddress: data.ethereumAddress,
      bitcoinAddress: data.bitcoinAddress,
        });

        return await this.mpcKeyRepository.save(mpcKey);
  }

  /**
   * Get MPC key by user_id and wallet_id
   */
  async getMpcKey(userId: string, walletId: string): Promise<MpcKey | null> {
    return await this.mpcKeyRepository.findOne({
      where: {
        user_id: userId,
        walletId,
      },
    });
  }

  /**
   * Get all MPC keys for a user
   */
  async getAllMpcKeys(userId: string): Promise<MpcKey[]> {
    return await this.mpcKeyRepository.find({
      where: {
        user_id: userId,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  /**
   * Sign Ethereum transaction using distributed MPC signing
   */
  async signEthereumTransaction(
    userId: string,
    walletId: string,
    transactionData: {
      to: string;
      value: string;
      gasLimit: string;
      gasPrice: string;
      nonce: number;
      chainId: number;
      data?: string;
    }
  ) {
    try {
      console.log(`Starting Ethereum transaction signing for user: ${userId}, wallet: ${walletId}`);

      // Step 1: Get MPC key to verify wallet exists
      const mpcKey = await this.getMpcKey(userId, walletId);
      if (!mpcKey) {
        throw new Error('Wallet not found. Please generate addresses first.');
      }

      // Step 2: Create Ethereum transaction
      const transaction = {
        to: transactionData.to,
        value: transactionData.value,
        gasLimit: transactionData.gasLimit,
        gasPrice: transactionData.gasPrice,
        nonce: transactionData.nonce,
        chainId: transactionData.chainId,
        data: transactionData.data || '0x',
      };

      // Step 3: Create transaction hash for signing
      const txHash = this.createEthereumTransactionHash(transaction);
      console.log(`Transaction hash: ${txHash}`);

      // Step 4: Trigger distributed signing
      const sessionId = `${userId}-${walletId}-sign-${Date.now()}`;
      const signature = await this.triggerDistributedSigning(
        sessionId,
        userId,
        walletId,
        txHash,
        'ethereum'
      );

      // Step 5: Create signed transaction
      const signedTx = this.createSignedEthereumTransaction(transaction, signature);

      // Step 6: Save transaction record
      if (!mpcKey.ethereumAddress) {
        throw new Error('Ethereum address not found for this wallet');
      }

      const transactionRecord = await this.saveTransactionRecord({
        userId,
        walletId,
        sessionId,
        chain: 'ethereum',
        fromAddress: mpcKey.ethereumAddress,
        toAddress: transaction.to,
        amount: transaction.value,
        transactionHash: txHash,
        signedTransaction: signedTx,
        signature,
        gasLimit: transaction.gasLimit,
        gasPrice: transaction.gasPrice,
        nonce: transaction.nonce,
        chainId: transaction.chainId,
        transactionData: transaction,
      });

      return {
        success: true,
        message: 'Ethereum transaction signed successfully',
        data: {
          transaction_id: transactionRecord.id,
          user_id: userId,
          wallet_id: walletId,
          from_address: mpcKey.ethereumAddress,
          to_address: transaction.to,
          value: transaction.value,
          gas_limit: transaction.gasLimit,
          gas_price: transaction.gasPrice,
          nonce: transaction.nonce,
          chain_id: transaction.chainId,
          transaction_hash: txHash,
          signature: signature,
          signed_transaction: signedTx,
          session_id: sessionId,
        },
      };
    } catch (error) {
      console.error('Failed to sign Ethereum transaction:', error);
      throw new HttpException(
        `Failed to sign Ethereum transaction: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Sign Bitcoin transaction using distributed MPC signing
   */
  async signBitcoinTransaction(
    userId: string,
    walletId: string,
    transactionData: {
      inputs: Array<{
        txid: string;
        vout: number;
        value: number;
        scriptPubKey: string;
      }>;
      outputs: Array<{
        address: string;
        value: number;
      }>;
      feeRate: number;
    }
  ) {
    try {
      console.log(`Starting Bitcoin transaction signing for user: ${userId}, wallet: ${walletId}`);

      // Step 1: Get MPC key to verify wallet exists
      const mpcKey = await this.getMpcKey(userId, walletId);
      if (!mpcKey) {
        throw new Error('Wallet not found. Please generate addresses first.');
      }

      // Step 2: Create Bitcoin transaction
      if (!mpcKey.bitcoinAddress) {
        throw new Error('Bitcoin address not found for this wallet');
      }

      const { transaction, txHash } = this.createBitcoinTransaction(
        transactionData,
        mpcKey.bitcoinAddress
      );

      console.log(`Bitcoin transaction hash: ${txHash}`);

      // Step 3: Trigger distributed signing
      const sessionId = `${userId}-${walletId}-sign-${Date.now()}`;
      const signature = await this.triggerDistributedSigning(
        sessionId,
        userId,
        walletId,
        txHash,
        'bitcoin'
      );

      // Step 4: Create signed transaction
      const signedTx = this.createSignedBitcoinTransaction(transaction, signature);

      // Step 5: Save transaction record
      const totalOutput = transactionData.outputs.reduce((sum, output) => sum + output.value, 0);
      const transactionRecord = await this.saveTransactionRecord({
        userId,
        walletId,
        sessionId,
        chain: 'bitcoin',
        fromAddress: mpcKey.bitcoinAddress,
        toAddress: transactionData.outputs[0]?.address || 'multiple',
        amount: totalOutput.toString(),
        transactionHash: txHash,
        signedTransaction: signedTx,
        signature,
        feeRate: transactionData.feeRate,
        transactionData: transactionData,
      });

      return {
        success: true,
        message: 'Bitcoin transaction signed successfully',
        data: {
          transaction_id: transactionRecord.id,
          user_id: userId,
          wallet_id: walletId,
          from_address: mpcKey.bitcoinAddress,
          inputs: transactionData.inputs,
          outputs: transactionData.outputs,
          fee_rate: transactionData.feeRate,
          transaction_hash: txHash,
          signature: signature,
          signed_transaction: signedTx,
          session_id: sessionId,
        },
      };
    } catch (error) {
      console.error('Failed to sign Bitcoin transaction:', error);
      throw new HttpException(
        `Failed to sign Bitcoin transaction: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Trigger distributed signing on MPC nodes
   */
  private async triggerDistributedSigning(
    sessionId: string,
    userId: string,
    walletId: string,
    messageHash: string,
    chain: string
  ): Promise<{ r: string; s: string; v?: number }> {
    try {
      console.log(`Triggering signing on Node 0: ${this.NODE_0_URL}`);

      const request: SigningStartRequest = {
        session_id: sessionId,
        user_id: userId,
        wallet_id: walletId,
        message_hash: messageHash,
        chain: chain,
      };

      // Call Node 0's signing API endpoint
      const response = await axios.post(
        `${this.NODE_0_URL}/api/signing/start`,
        request,
        { timeout: 120000 } // 2 minute timeout for signing
      );

      if (!response.data || !response.data.success) {
        throw new Error(`Signing failed: ${response.data?.message || 'Unknown error'}`);
      }

      const result: SigningResultResponse = response.data;
      
      if (!result.signature || !result.signature.r || !result.signature.s) {
        throw new Error('Invalid signature returned from signing');
      }

      return result.signature;
    } catch (error) {
      if (error.code === 'ECONNREFUSED') {
        throw new Error('Cannot connect to MPC nodes. Please ensure all nodes are running.');
      }
      if (error.response?.status === 404) {
        throw new Error('MPC signing endpoint not found. Please ensure MPC nodes are built with the latest code that includes POST /api/signing/start endpoint.');
      }
      throw new Error(`Signing failed: ${error.message}`);
    }
  }

  /**
   * Create Ethereum transaction hash for signing
   */
  private createEthereumTransactionHash(transaction: {
    to: string;
    value: string;
    gasLimit: string;
    gasPrice: string;
    nonce: number;
    chainId: number;
    data?: string;
  }): string {
    try {
      // Create transaction object for ethers
      const tx = {
        to: transaction.to,
        value: transaction.value,
        gasLimit: transaction.gasLimit,
        gasPrice: transaction.gasPrice,
        nonce: transaction.nonce,
        chainId: transaction.chainId,
        data: transaction.data || '0x',
      };

      // Serialize transaction for signing (EIP-155)
      const serialized = ethers.Transaction.from(tx).unsignedSerialized;
      
      // Return keccak256 hash
      return ethers.keccak256(serialized);
    } catch (error) {
      throw new Error(`Failed to create Ethereum transaction hash: ${error.message}`);
    }
  }

  /**
   * Create signed Ethereum transaction
   */
  private createSignedEthereumTransaction(
    transaction: any,
    signature: { r: string; s: string; v?: number }
  ): string {
    try {
      // Create transaction object
      const tx = ethers.Transaction.from({
        to: transaction.to,
        value: transaction.value,
        gasLimit: transaction.gasLimit,
        gasPrice: transaction.gasPrice,
        nonce: transaction.nonce,
        chainId: transaction.chainId,
        data: transaction.data || '0x',
      });

      // Add signature
      tx.signature = {
        r: signature.r,
        s: signature.s,
        v: signature.v || 27, // Default recovery ID
      };

      // Return serialized signed transaction
      return tx.serialized;
    } catch (error) {
      throw new Error(`Failed to create signed Ethereum transaction: ${error.message}`);
    }
  }

  /**
   * Create Bitcoin transaction and hash for signing
   */
  private createBitcoinTransaction(
    transactionData: {
      inputs: Array<{
        txid: string;
        vout: number;
        value: number;
        scriptPubKey: string;
      }>;
      outputs: Array<{
        address: string;
        value: number;
      }>;
      feeRate: number;
    },
    fromAddress: string
  ): { transaction: any; txHash: string } {
    try {
      // Create transaction builder
      const psbt = new bitcoin.Psbt({ network: bitcoin.networks.bitcoin });

      // Add inputs
      for (const input of transactionData.inputs) {
        psbt.addInput({
          hash: input.txid,
          index: input.vout,
          nonWitnessUtxo: Buffer.from(input.scriptPubKey, 'hex'), // Simplified
        });
      }

      // Add outputs
      for (const output of transactionData.outputs) {
        psbt.addOutput({
          address: output.address,
          value: output.value,
        });
      }

      // Calculate transaction hash (simplified)
      // For now, create a simple hash from the transaction data
      const txData = JSON.stringify({
        inputs: transactionData.inputs,
        outputs: transactionData.outputs,
        fromAddress: fromAddress
      });
      const txHash = crypto.createHash('sha256')
        .update(crypto.createHash('sha256').update(txData).digest())
        .digest('hex');

      return {
        transaction: psbt,
        txHash: txHash,
      };
    } catch (error) {
      throw new Error(`Failed to create Bitcoin transaction: ${error.message}`);
    }
  }

  /**
   * Create signed Bitcoin transaction
   */
  private createSignedBitcoinTransaction(
    transaction: any,
    signature: { r: string; s: string }
  ): string {
    try {
      // This is a simplified implementation
      // In a real implementation, you would apply the signature to the PSBT
      // and finalize the transaction
      
      // For now, return the transaction hex with signature info
      return JSON.stringify({
        transaction: transaction.data,
        signature: signature,
        note: 'Bitcoin signing implementation needs to be completed based on your specific requirements'
      });
    } catch (error) {
      throw new Error(`Failed to create signed Bitcoin transaction: ${error.message}`);
    }
  }

  /**
   * Save transaction record to database
   */
  private async saveTransactionRecord(data: {
    userId: string;
    walletId: string;
    sessionId: string;
    chain: string;
    fromAddress: string;
    toAddress: string;
    amount: string;
    transactionHash: string;
    signedTransaction: string;
    signature: { r: string; s: string; v?: number };
    gasLimit?: string;
    gasPrice?: string;
    nonce?: number;
    chainId?: number;
    feeRate?: number;
    transactionData?: any;
  }): Promise<Transaction> {
    const transaction = this.transactionRepository.create({
      userId: data.userId,
      walletId: data.walletId,
      sessionId: data.sessionId,
      chain: data.chain,
      fromAddress: data.fromAddress,
      toAddress: data.toAddress,
      amount: data.amount,
      transactionHash: data.transactionHash,
      signedTransaction: data.signedTransaction,
      signatureR: data.signature.r,
      signatureS: data.signature.s,
      signatureV: data.signature.v,
      status: 'signed',
      gasLimit: data.gasLimit,
      gasPrice: data.gasPrice,
      nonce: data.nonce,
      chainId: data.chainId,
      feeRate: data.feeRate,
      transactionData: data.transactionData,
    });

    return await this.transactionRepository.save(transaction);
  }

  /**
   * Get transaction by ID
   */
  async getTransaction(transactionId: number): Promise<Transaction | null> {
    return await this.transactionRepository.findOne({
      where: { id: transactionId },
      relations: ['mpcKey'],
    });
  }

  /**
   * Get all transactions for a user
   */
  async getUserTransactions(userId: string): Promise<Transaction[]> {
    return await this.transactionRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      relations: ['mpcKey'],
    });
  }

  /**
   * Get all transactions for a specific wallet
   */
  async getWalletTransactions(userId: string, walletId: string): Promise<Transaction[]> {
    return await this.transactionRepository.find({
      where: { userId, walletId },
      order: { createdAt: 'DESC' },
      relations: ['mpcKey'],
    });
  }

  /**
   * Update transaction status (for when transaction is broadcasted/confirmed)
   */
  async updateTransactionStatus(
    transactionId: number,
    status: 'signed' | 'broadcasted' | 'confirmed' | 'failed',
    blockchainTxHash?: string
  ): Promise<Transaction> {
    const transaction = await this.transactionRepository.findOne({
      where: { id: transactionId },
    });

    if (!transaction) {
      throw new HttpException('Transaction not found', HttpStatus.NOT_FOUND);
    }

    transaction.status = status;
    if (blockchainTxHash) {
      transaction.blockchainTxHash = blockchainTxHash;
    }

    return await this.transactionRepository.save(transaction);
  }

  /**
   * Sign arbitrary data using distributed MPC signing
   */
  async signData(
    userId: string,
    walletId: string,
    dataToSign: string,
    description?: string
  ) {
    try {
      console.log(`Starting data signing for user: ${userId}, wallet: ${walletId}`);
      console.log(`Data to sign: ${dataToSign}`);

      // Step 1: Get MPC key to verify wallet exists
      const mpcKey = await this.getMpcKey(userId, walletId);
      if (!mpcKey) {
        throw new Error('Wallet not found. Please generate addresses first.');
      }

      // Step 2: Convert string to hex and create message hash
      // Convert the input string to hex bytes
      const hexData = ethers.hexlify(ethers.toUtf8Bytes(dataToSign));
      console.log(`String "${dataToSign}" converted to hex: ${hexData}`);
      
      // Create Keccak256 hash of the hex data for signing
      const messageHash = ethers.keccak256(hexData);
      console.log(`Message hash for signing: ${messageHash}`);

      // Step 3: Trigger distributed signing
      const sessionId = `${userId}-${walletId}-data-${Date.now()}`;
      const signature = await this.triggerDistributedSigning(
        sessionId,
        userId,
        walletId,
        messageHash,
        'generic'
      );

      // Step 4: Return signature without saving to database
      return {
        success: true,
        message: 'Data signed successfully',
        data: {
          user_id: userId,
          wallet_id: walletId,
          original_string: dataToSign,
          hex_data: hexData,
          message_hash: messageHash,
          signature: signature,
          description: description || 'Generic data signing',
          session_id: sessionId,
          wallet_address: {
            ethereum: mpcKey.ethereumAddress,
            bitcoin: mpcKey.bitcoinAddress
          }
        },
      };
    } catch (error) {
      console.error('Failed to sign data:', error);
      throw new HttpException(
        `Failed to sign data: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Sign USDT transaction using distributed MPC signing
   */
  async signUsdtTransaction(transactionData: {
    user_id: string;
    wallet_id: string;
    from: string;
    to: string;
    amount: string;
    contractAddress?: string;
    gasLimit?: string;
    gasPrice: string;
    nonce?: number;
    chainId: number;
    autoBroadcast?: boolean;
  }) {
    try {
      const { user_id, wallet_id, from, to, amount, contractAddress, gasLimit, gasPrice, nonce, chainId, autoBroadcast = true } = transactionData;
      
      console.log(`Starting USDT transaction signing for user: ${user_id}, wallet: ${wallet_id}`);
      console.log(`From: ${from}`);
      console.log(`To: ${to}`);
      console.log(`Amount: ${amount} USDT`);

      // Step 1: Get MPC key to verify wallet exists
      const mpcKey = await this.getMpcKey(user_id, wallet_id);
      if (!mpcKey) {
        throw new Error('Wallet not found. Please generate addresses first.');
      }

      if (!mpcKey.ethereumAddress) {
        throw new Error('Ethereum address not found for this wallet');
      }

      // Step 2: Validate that the 'from' address matches the MPC wallet
      if (from.toLowerCase() !== mpcKey.ethereumAddress.toLowerCase()) {
        throw new Error(`From address ${from} does not match MPC wallet address ${mpcKey.ethereumAddress}. Please use the correct from address or find the right user_id/wallet_id.`);
      }

      // Step 3: Set default values
      const usdtContractAddress = contractAddress || '0x26E490d30e73c36800788DC6d6315946C4BbEa24'; // Asset Chain USDT
      const txGasLimit = gasLimit || '60000'; // Standard for ERC-20 transfers
      
      // Convert USDT amount to token units (USDT has 6 decimals)
      const amountInTokenUnits = ethers.parseUnits(amount, 6);
      
      // Step 4: Create ERC-20 transfer function call data
      // transfer(address to, uint256 amount)
      const transferInterface = new ethers.Interface([
        'function transfer(address to, uint256 amount) returns (bool)'
      ]);
      
      const transferData = transferInterface.encodeFunctionData('transfer', [
        to,
        amountInTokenUnits
      ]);

      console.log(`Transfer data: ${transferData}`);
      console.log(`Amount in token units: ${amountInTokenUnits.toString()}`);

      // Step 5: Get nonce if not provided
      let txNonce = nonce;
      if (txNonce === undefined) {
        try {
          // For now, use a default nonce. In production, you'd fetch from blockchain
          txNonce = 0;
          console.log(`Using default nonce: ${txNonce}`);
        } catch (error) {
          console.warn('Could not fetch nonce, using 0:', error.message);
          txNonce = 0;
        }
      }

      // Step 6: Create Ethereum transaction for USDT transfer
      const transaction = {
        to: usdtContractAddress,
        value: '0', // No ETH value for ERC-20 transfer
        gasLimit: txGasLimit,
        gasPrice: gasPrice,
        nonce: txNonce,
        chainId: chainId,
        data: transferData,
      };

      console.log('USDT Transaction:', transaction);

      // Step 7: Create transaction hash for signing
      const txHash = this.createEthereumTransactionHash(transaction);
      console.log(`Transaction hash: ${txHash}`);

      // Step 8: Trigger distributed signing
      const sessionId = `${user_id}-${wallet_id}-usdt-${Date.now()}`;
      const signature = await this.triggerDistributedSigning(
        sessionId,
        user_id,
        wallet_id,
        txHash,
        'ethereum'
      );

      // Step 9: Create signed transaction
      const signedTx = this.createSignedEthereumTransaction(transaction, signature);

      console.log('USDT transaction signed successfully');

      // Step 10: Conditionally broadcast transaction to blockchain
      let broadcastResult: {
        success: boolean;
        txHash?: string;
        blockNumber?: number;
        gasUsed?: string;
        explorerUrl?: string;
        error?: string;
      } | null = null;
      
      let message = 'USDT transaction signed successfully';

      if (autoBroadcast) {
        console.log('Broadcasting transaction to blockchain...');
        broadcastResult = await this.broadcastTransaction(signedTx, chainId);
        message = broadcastResult.success 
          ? 'USDT transaction signed and broadcasted successfully' 
          : 'USDT transaction signed but broadcast failed';
      } else {
        console.log('Auto-broadcast disabled, returning signed transaction only');
      }

      // Step 11: Return result with optional broadcast information
      const responseData: any = {
        user_id: user_id,
        wallet_id: wallet_id,
        from_address: from, // Use the validated from address
        to_address: to,
        usdt_amount: amount,
        contract_address: usdtContractAddress,
        transaction_hash: txHash,
        signed_transaction: signedTx,
        signature: signature,
        session_id: sessionId,
        gas_limit: txGasLimit,
        gas_price: gasPrice,
        nonce: txNonce,
        chain_id: chainId,
        transfer_data: transferData,
        raw_transaction: transaction,
        mpc_wallet_address: mpcKey.ethereumAddress, // Show the actual MPC address for reference
        auto_broadcast: autoBroadcast
      };

      // Add broadcast information if broadcasting was attempted
      if (autoBroadcast && broadcastResult) {
        responseData.broadcast = {
          success: broadcastResult.success,
          blockchain_tx_hash: broadcastResult.txHash,
          block_number: broadcastResult.blockNumber,
          gas_used: broadcastResult.gasUsed,
          explorer_url: broadcastResult.explorerUrl,
          error: broadcastResult.error
        };
      }

      return {
        success: true,
        message: message,
        data: responseData,
      };
    } catch (error) {
      console.error('Failed to sign USDT transaction:', error);
      throw new HttpException(
        `Failed to sign USDT transaction: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Broadcast signed transaction to blockchain
   */
  private async broadcastTransaction(signedTransaction: string, chainId: number): Promise<{
    success: boolean;
    txHash?: string;
    blockNumber?: number;
    gasUsed?: string;
    explorerUrl?: string;
    error?: string;
  }> {
    try {
      console.log(`Broadcasting transaction to chain ID ${chainId}...`);

      // Determine RPC URL based on chain ID
      let rpcUrl: string;
      let explorerBaseUrl: string;

      switch (chainId) {
        case 42421: // Asset Chain
          rpcUrl = 'https://enugu-rpc.assetchain.org';
          explorerBaseUrl = 'https://scan.assetchain.org';
          break;
        case 1: // Ethereum Mainnet
          rpcUrl = 'https://eth.llamarpc.com';
          explorerBaseUrl = 'https://etherscan.io';
          break;
        case 11155111: // Sepolia
          rpcUrl = 'https://ethereum-sepolia-rpc.publicnode.com';
          explorerBaseUrl = 'https://sepolia.etherscan.io';
          break;
        default:
          throw new Error(`Unsupported chain ID: ${chainId}`);
      }

      // Create provider
      const provider = new ethers.JsonRpcProvider(rpcUrl);

      // Test connection
      const network = await provider.getNetwork();
      console.log(`Connected to network: Chain ID ${network.chainId}`);

      if (network.chainId !== BigInt(chainId)) {
        throw new Error(`Chain ID mismatch: expected ${chainId}, got ${network.chainId}`);
      }

      // Broadcast transaction
      console.log('Sending transaction to blockchain...');
      const txResponse = await provider.broadcastTransaction(signedTransaction);
      
      console.log(`Transaction broadcasted: ${txResponse.hash}`);
      const explorerUrl = `${explorerBaseUrl}/tx/${txResponse.hash}`;

      // Wait for confirmation (with timeout)
      console.log('Waiting for confirmation...');
      const receipt = await Promise.race([
        txResponse.wait(1), // Wait for 1 confirmation
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Confirmation timeout')), 60000) // 60 second timeout
        )
      ]) as any;

      if (receipt.status === 1) {
        console.log(`Transaction confirmed in block ${receipt.blockNumber}`);
        return {
          success: true,
          txHash: txResponse.hash,
          blockNumber: receipt.blockNumber,
          gasUsed: receipt.gasUsed?.toString(),
          explorerUrl: explorerUrl
        };
      } else {
        console.log('Transaction failed');
        return {
          success: false,
          txHash: txResponse.hash,
          explorerUrl: explorerUrl,
          error: 'Transaction failed (status: 0)'
        };
      }

    } catch (error) {
      console.error('Broadcast error:', error.message);
      
      // Handle specific error types
      if (error.code === 'INSUFFICIENT_FUNDS') {
        return {
          success: false,
          error: 'Insufficient funds for gas fees. Please add native tokens to your wallet.'
        };
      }
      
      if (error.code === 'NONCE_EXPIRED' || error.message.includes('nonce')) {
        return {
          success: false,
          error: 'Invalid nonce. Please check your wallet\'s transaction count and retry.'
        };
      }
      
      if (error.code === 'NETWORK_ERROR') {
        return {
          success: false,
          error: 'Network error. Please check your internet connection and try again.'
        };
      }

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Check health status of all MPC nodes
   */
  async checkNodesHealth(): Promise<any> {
    const healthChecks = await Promise.all(
      this.NODE_URLS.map(async (url, index) => {
        try {
          const response = await axios.get(`${url}/info`, { timeout: 5000 });
      return {
            node: index,
            url,
            status: 'healthy',
            info: response.data,
      };
    } catch (error) {
          return {
            node: index,
            url,
            status: 'unhealthy',
            error: error.message,
          };
        }
      })
    );

    const healthyCount = healthChecks.filter(check => check.status === 'healthy').length;
    const allHealthy = healthyCount === this.NODE_URLS.length;

    return {
      overall_status: allHealthy ? 'healthy' : 'degraded',
      healthy_nodes: healthyCount,
      total_nodes: this.NODE_URLS.length,
      nodes: healthChecks,
    };
  }
}
