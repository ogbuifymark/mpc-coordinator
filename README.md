# MPC Coordinator

A NestJS-based coordinator service for managing Multi-Party ECDSA (MPC) key shares and generating cryptocurrency addresses. This service orchestrates distributed key generation across multiple MPC nodes and provides a unified API for wallet address generation.

## Features

- **Distributed Key Generation**: Triggers and coordinates threshold key generation across 3 MPC nodes
- **Multi-Node Management**: Manages communication with distributed Rust MPC nodes
- **Address Generation**: Supports Ethereum and Bitcoin address generation from MPC public keys
- **Health Monitoring**: Real-time health checks for all MPC nodes
- **Secure API**: No sensitive key data exposed in API responses
- **Threshold Security**: 2-of-3 threshold signature scheme
- **MySQL Storage**: Each node stores its key share in isolated MySQL database

## Architecture

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│  MPC Node 0     │    │  MPC Node 1     │    │  MPC Node 2     │
│  :8000          │    │  :8001          │    │  :8002          │
│  mpc-node-0 DB  │    │  mpc-node-1 DB  │    │  mpc-node-2 DB  │
└─────────────────┘    └─────────────────┘    └─────────────────┘
         │                       │                       │
         └───────────────────────┼───────────────────────┘
                                 │ Coordinates DKG
                    ┌─────────────────────┐
                    │  MPC Coordinator    │
                    │  :3000 (NestJS)     │
                    │  mpc_coordinator DB │
                    └─────────────────────┘
```

## Quick Start

### Prerequisites

1. **MySQL** must be running
2. **Rust** toolchain installed (for building MPC nodes)
3. **Node.js** v16+ and npm installed

### Step 1: Set Up MPC Nodes

Navigate to the MPC node directory and set up the environment:

```bash
cd ../../mpc-node/cggmp21-node

# Create .env file with MySQL credentials
cat > .env << EOF
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASS=your_mysql_password
DB_NAME=mpc-node-<mpc-node-nodenumber>
EOF

# Setup MySQL databases (creates mpc-node-0, mpc-node-1, mpc-node-2)
./scripts/setup_mysql.sh

# Build the MPC node with MySQL support
cargo build --release --features mysql-storage

# Start all 3 nodes (runs in background)
./scripts/start_nodes.sh
```

**Verify nodes are running:**
```bash
# Check node 0
curl http://localhost:8000/health
curl http://localhost:8000/info

# Check node 1
curl http://localhost:8001/health

# Check node 2
curl http://localhost:8002/health
```

### Step 2: Set Up Coordinator

```bash
# Navigate to coordinator directory
cd ../../apps/coordinator

# Install dependencies
npm install

# Configure environment (create .env file)
cat > .env << EOF
NODE_ENV=development
PORT=3000
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASS=your_mysql_password
DB_NAME=mpc_coordinator
MPC_BASE_URL=http://localhost:8000
LOG_LEVEL=debug
EOF

# Start coordinator
npm run start:dev
```

### Step 3: Generate Keys and Addresses

**Trigger key generation and get addresses:**
```bash
curl -X POST http://localhost:3000/mpc/generate-addresses \
  -H "Content-Type: application/json" \
  -d '{
    "user_id": "user_001",
    "wallet_id": "wallet_001",
    "threshold": 2,
    "total_parties": 3
  }'
```

**Expected Response:**
```json
{
  "success": true,
  "message": "Addresses generated successfully",
  "data": {
    "user_id": "user_001",
    "wallet_id": "wallet_001",
    "public_key": "02eba63e866bf0d8cea4...",
    "ethereum_address": "0x1234567890abcdef...",
    "bitcoin_address": "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
    "threshold": 2,
    "total_parties": 3,
    "mpc_key_id": 1
  }
}
```

### Step 4: Verify Distributed Storage

Each node should have its own key share in its own database:

```bash
# Check Node 0's database
mysql -u root -p -e "SELECT id, party_index, public_key FROM mpc-node-0.key_shares;"

# Check Node 1's database
mysql -u root -p -e "SELECT id, party_index, public_key FROM mpc-node-1.key_shares;"

# Check Node 2's database
mysql -u root -p -e "SELECT id, party_index, public_key FROM mpc-node-2.key_shares;"
```

Each database should have exactly **1 record** with:
- Different `party_index` (0, 1, or 2)
- Same `public_key` across all nodes

## Installation

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment:**
   Create a `.env` file with your configuration:
   ```env
   NODE_ENV=development
   PORT=3000
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=root
   DB_PASS=your_password
   DB_NAME=mpc_coordinator
   MPC_BASE_URL=http://localhost:8000
   LOG_LEVEL=debug
   ```

3. **Start the application:**
   ```bash
   # Development
   npm run start:dev

   # Production
   npm run build
   npm run start:prod
   ```

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `NODE_ENV` | Environment (development/production) | `development` |
| `PORT` | Application port | `3000` |
| `DB_HOST` | MySQL host | `localhost` |
| `DB_PORT` | MySQL port | `3306` |
| `DB_USERNAME` | MySQL username | `root` |
| `DB_PASSWORD` | MySQL password | Required |

### Database Setup

**MPC Node Databases** (automatically created by `setup_mysql.sh`):
- `mpc-node-0` - Contains key share for Party 0
- `mpc-node-1` - Contains key share for Party 1
- `mpc-node-2` - Contains key share for Party 2

Each node database has a `key_shares` table created automatically.

**Coordinator Database**:
- `mpc_coordinator` - Stores generated MPC keys and wallet addresses

Table structure:
```sql
CREATE TABLE mpc_keys (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id VARCHAR(255) NOT NULL,
    wallet_id VARCHAR(255) NOT NULL,
    public_key TEXT NOT NULL,
    ethereum_address VARCHAR(255),
    bitcoin_address VARCHAR(255),
    threshold INT NOT NULL,
    total_parties INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY unique_user_wallet (user_id, wallet_id)
);
```

## API Endpoints

### Base URL: `http://localhost:3000/mpc`

### Key Generation & Address Generation

**POST** `/generate-addresses`

Triggers distributed key generation across MPC nodes and generates wallet addresses.

**Request Body:**
```json
{
  "user_id": "user_001",
  "wallet_id": "wallet_001",
  "threshold": 2,
  "total_parties": 3
}
```

**Response:**
```json
{
  "success": true,
  "message": "Addresses generated successfully",
  "data": {
    "user_id": "user_001",
    "wallet_id": "wallet_001",
    "public_key": "02eba63e866bf0d8cea4a0c022b...",
    "ethereum_address": "0x1234567890abcdef1234567890abcdef12345678",
    "bitcoin_address": "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
    "threshold": 2,
    "total_parties": 3,
    "mpc_key_id": 1
  }
}
```

**What this does:**
1. Coordinator calls Node 0's `/api/keygen/start` endpoint
2. Node 0 runs distributed key generation (DKG) protocol
3. Node 0 distributes each party's share to their respective nodes
4. Each node stores its share in its own MySQL database
5. Coordinator receives the shared public key
6. Coordinator derives Ethereum and Bitcoin addresses
7. Coordinator stores public key and addresses in `mpc_coordinator` database

### Get MPC Key

**GET** `/key/:user_id/:wallet_id`

Retrieve an existing MPC key and addresses for a user's wallet.

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "user_id": "user_001",
    "wallet_id": "wallet_001",
    "public_key": "02eba63e866bf0d8cea4a0c022b...",
    "ethereum_address": "0x1234567890abcdef1234567890abcdef12345678",
    "bitcoin_address": "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
    "threshold": 2,
    "total_parties": 3
  }
}
```

### Get All Keys for User

**GET** `/keys/:user_id`

Get all MPC keys for a specific user.

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "wallet_id": "wallet_001",
      "public_key": "02eba63e866bf0d8cea4a0c022b...",
      "ethereum_address": "0x1234567890abcdef1234567890abcdef12345678",
      "bitcoin_address": "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"
    }
  ]
}
```

### Health Check

**GET** `/nodes/health`

Check the health status of all MPC nodes.

**Response:**
```json
{
  "success": true,
  "message": "MPC nodes health status",
  "data": [
    {
      "party_index": 0,
      "url": "http://localhost:8000",
      "status": "healthy",
      "info": {
        "node_id": "node-0",
        "party_index": 0,
        "total_parties": 3,
        "threshold": 2
      }
    },
    {
      "party_index": 1,
      "url": "http://localhost:8001",
      "status": "healthy"
    },
    {
      "party_index": 2,
      "url": "http://localhost:8002",
      "status": "healthy"
    }
  ]
}
```

## Usage Examples

### Generate Keys and Addresses for a New Wallet

```bash
curl -X POST http://localhost:3000/mpc/generate-addresses \
  -H "Content-Type: application/json" \
  -d '{
    "user_id": "alice",
    "wallet_id": "wallet_main",
    "threshold": 2,
    "total_parties": 3
  }'
```

### Get Existing Wallet Addresses

```bash
curl http://localhost:3000/mpc/key/alice/wallet_main
```

### Check All Wallets for a User

```bash
curl http://localhost:3000/mpc/keys/alice
```

### Check MPC Nodes Health

```bash
curl http://localhost:3000/mpc/nodes/health
```

## How It Works

### Distributed Key Generation Flow

```
1. Client Request
   └─> POST /mpc/generate-addresses

2. Coordinator
   └─> POST http://localhost:8000/api/keygen/start
       {
         "session_id": "generated-uuid",
         "user_id": "alice",
         "wallet_id": "wallet_main",
         "threshold": 2,
         "total_parties": 3
       }

3. Node 0 (Initiator)
   ├─> Runs DKG Protocol (generates 3 key shares)
   ├─> Stores its share (party 0) in mpc-node-0 database
   ├─> POST http://localhost:8001/api/keygen/store (sends party 1's share)
   └─> POST http://localhost:8002/api/keygen/store (sends party 2's share)

4. Node 1 & Node 2
   └─> Store their respective shares in their databases

5. Node 0 Response
   └─> Returns shared public_key to coordinator

6. Coordinator
   ├─> Derives Ethereum address from public_key
   ├─> Derives Bitcoin address from public_key
   └─> Stores in mpc_coordinator database

7. Client Response
   └─> Returns { public_key, ethereum_address, bitcoin_address }
```

### Key Share Distribution

After key generation, each node has:

| Node | Database | Party Index | Share Data | Public Key |
|------|----------|-------------|------------|------------|
| Node 0 | mpc-node-0 | 0 | Encrypted share for party 0 | 02eba63e... (shared) |
| Node 1 | mpc-node-1 | 1 | Encrypted share for party 1 | 02eba63e... (shared) |
| Node 2 | mpc-node-2 | 2 | Encrypted share for party 2 | 02eba63e... (shared) |

**Important:**
- Each node stores ONLY its own share
- All shares have the SAME public key
- No single node can reconstruct the private key
- Need at least 2 nodes (threshold) to sign transactions

## Security Considerations

1. **No Private Key Exposure**: The API never returns private keys or sensitive key material
2. **Threshold Security**: Requires at least 2 out of 3 nodes to sign transactions
3. **Database Isolation**: Each MPC node has its own isolated database
4. **Distributed Storage**: No single point of failure - each node stores its share independently
5. **Input Validation**: All API inputs are validated and sanitized
6. **Encrypted Shares**: Key shares are stored encrypted in the database

## Development

### Running Tests

```bash
# Unit tests
npm run test

# E2E tests
npm run test:e2e

# Test coverage
npm run test:cov
```

### Building

```bash
# Build for production
npm run build

# Start production build
npm run start:prod
```

### Linting

```bash
# Lint code
npm run lint

# Fix linting issues
npm run lint:fix
```

## Monitoring

The coordinator provides several monitoring endpoints:

- `/api/v1/coordinator/health` - Node health status
- `/api/v1/coordinator/status` - Overall system status
- `/api/v1/coordinator/key-shares` - Key share availability

## Stopping Nodes

### Stop MPC Nodes

```bash
# From mpc-node/cggmp21-node directory
./scripts/stop_nodes.sh

# Or manually
pkill -f "target/release/node"
```

### Stop Coordinator

```bash
# Press Ctrl+C in the terminal running the coordinator
# Or if running in background
pkill -f "npm run start:dev"
```

## Troubleshooting

### Common Issues

1. **MPC Nodes Not Starting**
   ```bash
   # Check if MySQL databases exist
   mysql -u root -p -e "SHOW DATABASES LIKE 'mpc-node-%';"
   
   # Re-run setup if needed
   cd mpc-node/cggmp21-node
   ./scripts/setup_mysql.sh
   
   # Check if ports are in use
   lsof -i :8000
   lsof -i :8001
   lsof -i :8002
   ```

2. **Database Connection Failed**
   - Check MySQL credentials in `.env` files
   - Ensure MySQL service is running: `mysql.server start` or `brew services start mysql`
   - Verify network connectivity
   - Check database names: `mpc-node-0`, `mpc-node-1`, `mpc-node-2`

3. **Key Generation Failed**
   - Ensure all 3 MPC nodes are running and healthy
   - Check node logs for errors
   - Verify nodes can communicate (check firewall/network)
   - Test nodes individually: `curl http://localhost:8000/health`

4. **Address Generation Returns Error**
   - Check that key generation completed successfully
   - Verify public key exists in coordinator database
   - Check coordinator logs for detailed error messages

5. **Key Shares Not Distributed**
   - Verify each node's database has exactly 1 share
   - Check `party_index` is unique per node (0, 1, 2)
   - All shares should have the same `public_key`
   ```bash
   # Verify distribution
   for i in 0 1 2; do
     mysql -u root -p -e "SELECT party_index, public_key FROM mpc-node-$i.key_shares;"
   done
   ```

### Logs

**MPC Node Logs:**
```bash
# Nodes output to stdout when started with scripts/start_nodes.sh
# Check for errors:
tail -f /tmp/node-*.log  # If redirected to log files
```

**Coordinator Logs:**
The coordinator logs important events in development mode:
- Database connection status
- MPC node health checks
- Key generation requests
- Address derivation
- Error details with stack traces

### Reset Everything

If you need to start fresh:

```bash
# Stop all nodes
cd mpc-node/cggmp21-node
./scripts/stop_nodes.sh

# Clear all databases
mysql -u root -p << EOF
DROP DATABASE IF EXISTS mpc-node-0;
DROP DATABASE IF EXISTS mpc-node-1;
DROP DATABASE IF EXISTS mpc-node-2;
DROP DATABASE IF EXISTS mpc_coordinator;
EOF

# Recreate databases
./scripts/setup_mysql.sh

# Restart nodes
./scripts/start_nodes.sh

# Restart coordinator
cd ../../apps/coordinator
npm run start:dev
```

## License

This project is part of the Switch Wallet MPC system.
