import peerjsPkg from 'peerjs';
const Peer = peerjsPkg?.Peer || peerjsPkg?.default?.Peer || peerjsPkg?.default || peerjsPkg;

/**
 * Iron Horizon - Network Manager (Stage 6 Host-Authoritative WebRTC Architecture)
 * 
 * Supports:
 * - 2-4 Players via PeerJS DataChannels.
 * - Host-Authoritative: Host runs core game loop and broadcasts state at 20Hz.
 * - Clients send input actions and interpolate received state snapshots.
 * - Clean short 5-character room codes.
 * - AI handover on client disconnect.
 * - Graceful offline fallback.
 */

const PEER_PREFIX = 'iron-hz-';

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' }
];

export class NetworkManager {
  constructor() {
    this.mode = 'offline'; // 'offline' | 'host' | 'client'
    this.peer = null;
    this.hostConnection = null; // Client's connection to Host
    this.clientConnections = new Map(); // Host's connections to clients: slotId -> conn
    this.roomCode = null;
    this.localSlotId = 1;
    this.maxPlayers = 4;
    this.connected = false;
    this.isMatchRunning = false;

    // Snapshot tick settings: 20Hz (every 50ms)
    this.snapshotIntervalMs = 50;
    this.snapshotTimer = null;

    this.playerSlots = [
      { id: 1, name: 'Player 1 (Host)', type: 'local', team: 'player', color: '#38bdf8', ready: true, ping: 0 },
      { id: 2, name: 'Waiting for player...', type: 'empty', team: 'enemy', color: '#ef4444', ready: false, ping: 0 },
      { id: 3, name: 'AI Slot 3', type: 'ai', team: 'player', color: '#10b981', ready: true, ping: 0 },
      { id: 4, name: 'AI Slot 4', type: 'ai', team: 'enemy', color: '#f59e0b', ready: true, ping: 0 }
    ];

    this.listeners = new Map();
  }

  isOnlineCapable() {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  }

  on(event, callback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event).push(callback);
  }

  emit(event, payload) {
    if (this.listeners.has(event)) {
      this.listeners.get(event).forEach(cb => {
        try {
          cb(payload);
        } catch (err) {
          console.error(`[NetworkManager] Error in listener for ${event}:`, err);
        }
      });
    }
  }

  _generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  /**
   * HOST: Create a new room with a short 5-char code
   */
  async createRoom(customCode = null) {
    this.destroy();

    this.mode = 'host';
    this.localSlotId = 1;
    this.roomCode = customCode ? customCode.toUpperCase() : this._generateRoomCode();
    const peerId = `${PEER_PREFIX}${this.roomCode}`;

    return new Promise((resolve, reject) => {
      try {
        this.peer = new Peer(peerId, {
          config: { iceServers: ICE_SERVERS },
          debug: 3
        });

        this.peer.on('open', (id) => {
          this.connected = true;
          this.playerSlots[0] = {
            id: 1,
            name: 'Player 1 (Host)',
            type: 'local',
            team: 'player',
            color: '#38bdf8',
            ready: true,
            ping: 0
          };
          this.emit('room_created', { roomCode: this.roomCode, peerId: id });
          this.emit('lobby_update', this.playerSlots);
          resolve(this.roomCode);
        });

        this.peer.on('connection', (conn) => {
          this._handleIncomingClient(conn);
        });

        this.peer.on('error', (err) => {
          console.error('[NetworkManager Host Error]:', err);
          if (err.type === 'unavailable-id') {
            // Collision retry with new code
            this.createRoom().then(resolve).catch(reject);
          } else {
            this.emit('error', err.message || 'Host network error');
            reject(err);
          }
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  _handleIncomingClient(conn) {
    // Find next available slot (2 to 4)
    let assignedSlot = null;
    for (let i = 1; i < this.maxPlayers; i++) {
      if (this.playerSlots[i].type === 'empty' || this.playerSlots[i].type === 'ai') {
        assignedSlot = i + 1;
        break;
      }
    }

    if (!assignedSlot) {
      // Room full
      conn.send({ type: 'error', message: 'Room is full' });
      setTimeout(() => conn.close(), 500);
      return;
    }

    const onConnOpen = () => {
      this.clientConnections.set(assignedSlot, conn);

      this.playerSlots[assignedSlot - 1] = {
        id: assignedSlot,
        name: `Player ${assignedSlot}`,
        type: 'remote',
        team: assignedSlot % 2 === 0 ? 'enemy' : 'player',
        color: assignedSlot === 2 ? '#ef4444' : (assignedSlot === 3 ? '#10b981' : '#f59e0b'),
        ready: true,
        ping: 0
      };

      // Send initial slot info to the joining client
      conn.send({
        type: 'assigned_slot',
        slotId: assignedSlot,
        roomCode: this.roomCode,
        slots: this.playerSlots
      });

      // Broadcast updated lobby to all clients
      this._broadcastLobby();
      this.emit('player_joined', { slotId: assignedSlot });
    };

    if (conn.open) {
      onConnOpen();
    } else {
      conn.on('open', onConnOpen);
    }

    conn.on('data', (packet) => {
      this._handleClientMessage(assignedSlot, packet);
    });

    conn.on('close', () => {
      this._handleClientDisconnect(assignedSlot);
    });

    conn.on('error', () => {
      this._handleClientDisconnect(assignedSlot);
    });
  }

  _handleClientMessage(slotId, packet) {
    if (!packet || typeof packet !== 'object') return;

    if (packet.type === 'client_action') {
      // Forward client input action to local host GameState
      this.emit('player_action', {
        slotId,
        actionType: packet.actionType,
        data: packet.data
      });
    } else if (packet.type === 'chat') {
      this.emit('chat_message', { slotId, text: packet.text });
    }
  }

  _handleClientDisconnect(slotId) {
    if (this.clientConnections.has(slotId)) {
      this.clientConnections.delete(slotId);
    }

    // Requirement 4: Disconnects: if a player drops, their units are handed over to the AI.
    const slotIdx = slotId - 1;
    if (this.playerSlots[slotIdx]) {
      this.playerSlots[slotIdx].type = 'ai';
      this.playerSlots[slotIdx].name = `AI Opponent (Takeover P${slotId})`;
    }

    this.emit('player_disconnected', { slotId });
    this._broadcastLobby();

    // Broadcast disconnection notification to remaining clients
    this.broadcast({
      type: 'notification',
      message: `Player ${slotId} disconnected. AI has taken over their units.`
    });
  }

  _broadcastLobby() {
    this.broadcast({
      type: 'lobby_update',
      slots: this.playerSlots
    });
    this.emit('lobby_update', this.playerSlots);
  }

  /**
   * CLIENT: Join an existing room via 5-char code
   */
  async joinRoom(roomCode) {
    this.destroy();

    const cleanCode = (roomCode || '').trim().toUpperCase();
    if (cleanCode.length < 4) {
      throw new Error('Invalid room code length');
    }

    this.mode = 'client';
    this.roomCode = cleanCode;
    const targetPeerId = `${PEER_PREFIX}${cleanCode}`;

    return new Promise((resolve, reject) => {
      try {
        const clientPeerId = `${PEER_PREFIX}c-${Math.random().toString(36).substring(2, 9)}`;
        this.peer = new Peer(clientPeerId, {
          config: { iceServers: ICE_SERVERS },
          debug: 3
        });

        let connectionTimeout = setTimeout(() => {
          if (!this.connected) {
            this.destroy();
            reject(new Error('Connection timed out. Check room code.'));
          }
        }, 35000);

        this.peer.on('open', (id) => {
          console.log('[NetworkManager Client Peer opened with id]:', id, 'connecting to target:', targetPeerId);
          this.hostConnection = this.peer.connect(targetPeerId, { reliable: true });

          const onHostOpen = () => {
            console.log('[NetworkManager Client hostConnection OPEN to]:', targetPeerId);
            clearTimeout(connectionTimeout);
            this.connected = true;
            this.emit('connected_to_host', { roomCode: this.roomCode });
            resolve(this.roomCode);
          };

          if (this.hostConnection.open) {
            onHostOpen();
          } else {
            this.hostConnection.on('open', onHostOpen);
          }

          this.hostConnection.on('data', (packet) => {
            this._handleHostMessage(packet);
          });

          this.hostConnection.on('close', () => {
            this.connected = false;
            this.emit('host_disconnected');
          });

          this.hostConnection.on('error', (err) => {
            console.error('[HostConnection Error]:', err);
            clearTimeout(connectionTimeout);
            reject(err);
          });
        });

        this.peer.on('error', (err) => {
          console.error('[Client Peer Error]:', err);
          clearTimeout(connectionTimeout);
          reject(err);
        });
      } catch (e) {
        console.error('[Client joinRoom exception]:', e);
        reject(e);
      }
    });
  }

  _handleHostMessage(packet) {
    if (!packet || typeof packet !== 'object') return;

    switch (packet.type) {
      case 'assigned_slot':
        this.localSlotId = packet.slotId;
        this.playerSlots = packet.slots;
        this.emit('slot_assigned', { slotId: this.localSlotId, slots: this.playerSlots });
        break;

      case 'lobby_update':
        this.playerSlots = packet.slots;
        this.emit('lobby_update', this.playerSlots);
        break;

      case 'match_start':
        this.isMatchRunning = true;
        this.emit('match_started', packet.config);
        break;

      case 'state_snapshot':
        // State received at 20Hz from authoritative host
        this.emit('snapshot', packet.snapshot);
        break;

      case 'notification':
        this.emit('notification', packet.message);
        break;

      case 'error':
        this.emit('error', packet.message);
        break;
    }
  }

  /**
   * HOST: Launch match and start snapshot broadcasting
   */
  startMatch(matchConfig) {
    if (this.mode !== 'host') return;
    this.isMatchRunning = true;

    this.broadcast({
      type: 'match_start',
      config: matchConfig
    });

    this.emit('match_started', matchConfig);
  }

  /**
   * Broadcast message to all connected clients
   */
  broadcast(packet) {
    if (this.mode !== 'host') return;
    for (const conn of this.clientConnections.values()) {
      if (conn && conn.open) {
        conn.send(packet);
      }
    }
  }

  /**
   * HOST: Send game state snapshot at 20Hz (every 50ms)
   */
  sendStateSnapshot(snapshot) {
    if (this.mode !== 'host' || !this.isMatchRunning) return;
    this.broadcast({
      type: 'state_snapshot',
      snapshot
    });
  }

  /**
   * CLIENT: Dispatch action (movement, selection) to host
   */
  dispatchAction(actionType, actionData) {
    if (this.mode === 'client') {
      if (this.hostConnection && this.hostConnection.open) {
        this.hostConnection.send({
          type: 'client_action',
          actionType,
          data: actionData
        });
      }
    } else if (this.mode === 'host' || this.mode === 'offline') {
      // Local immediate action
      this.emit('player_action', {
        slotId: this.localSlotId,
        actionType,
        data: actionData
      });
    }
  }

  destroy() {
    this.isMatchRunning = false;
    if (this.snapshotTimer) {
      clearInterval(this.snapshotTimer);
      this.snapshotTimer = null;
    }
    if (this.hostConnection) {
      try { this.hostConnection.close(); } catch (e) {}
      this.hostConnection = null;
    }
    for (const conn of this.clientConnections.values()) {
      try { conn.close(); } catch (e) {}
    }
    this.clientConnections.clear();

    if (this.peer) {
      try { this.peer.destroy(); } catch (e) {}
      this.peer = null;
    }

    this.connected = false;
    this.mode = 'offline';
  }
}
