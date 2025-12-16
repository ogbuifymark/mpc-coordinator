import { ApiProperty } from '@nestjs/swagger';

export class ApiResponseDto<T = any> {
  @ApiProperty({ description: 'Response status', example: 'success' })
  status: 'success' | 'error';

  @ApiProperty({ description: 'Response message', example: 'Operation completed successfully' })
  message: string;

  @ApiProperty({ description: 'Response data', required: false })
  data?: T;

  @ApiProperty({ description: 'Error details (only present when status is error)', required: false })
  error?: {
    code?: string;
    details?: any;
  };

  constructor(status: 'success' | 'error', message: string, data?: T, error?: any) {
    this.status = status;
    this.message = message;
    this.data = data;
    this.error = error;
  }

  static success<T>(message: string, data?: T): ApiResponseDto<T> {
    return new ApiResponseDto('success', message, data);
  }

  static error(message: string, error?: any): ApiResponseDto {
    return new ApiResponseDto('error', message, undefined, error);
  }
}


