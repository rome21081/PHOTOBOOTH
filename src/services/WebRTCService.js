export class WebRTCService extends EventTarget {
  constructor({ socket, role, stream = null, iceServers = defaultIceServers() }) {
    super();
    this.socket = socket;
    this.role = role;
    this.stream = stream;
    this.iceServers = iceServers;
    this.peer = null;
    this.remoteStream = new MediaStream();
    this.dataChannel = null;
    this.dataChannelReady = null;
    this.pendingCandidates = [];
    this.offerStarted = false;
    this.listeners = new AbortController();
    this.bindSocket();
  }

  bindSocket() {
    const listen = (type, handle) => {
      this.socket.addEventListener(type, ({ detail }) => {
        handle(detail).catch((error) => {
          if (!this.listeners.signal.aborted) this.dispatch("connection-error", { message: error.message });
        });
      }, { signal: this.listeners.signal });
    };

    listen("webrtc-offer", async ({ offer }) => {
      const peer = this.ensurePeer();
      await this.applyRemoteDescription(peer, offer);
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      if (this.peer === peer) this.socket.send("webrtc-answer", { answer: peer.localDescription });
    });

    listen("webrtc-answer", async ({ answer }) => {
      if (this.peer?.signalingState !== "have-local-offer") return;
      await this.applyRemoteDescription(this.peer, answer);
    });

    listen("ice-candidate", async ({ candidate }) => {
      if (!candidate) return;
      if (!this.peer?.remoteDescription) {
        this.pendingCandidates.push(candidate);
        return;
      }
      await this.addCandidate(this.peer, candidate);
    });
  }

  async applyRemoteDescription(peer, description) {
    await peer.setRemoteDescription(description);
    for (const candidate of this.pendingCandidates.splice(0)) {
      await this.addCandidate(peer, candidate);
    }
  }

  async addCandidate(peer, candidate) {
    try {
      await peer.addIceCandidate(candidate);
    } catch {
      this.dispatch("connection-state", { state: "candidate-error" });
    }
  }

  async startCaller() {
    if (this.offerStarted) return;
    this.offerStarted = true;
    try {
      const peer = this.ensurePeer();
      const offer = await peer.createOffer({ offerToReceiveVideo: this.role === "booth" });
      await peer.setLocalDescription(offer);
      if (this.peer === peer) this.socket.send("webrtc-offer", { offer: peer.localDescription });
    } catch (error) {
      this.offerStarted = false;
      throw error;
    }
  }

  ensurePeer() {
    if (this.peer) return this.peer;

    this.peer = new RTCPeerConnection({ iceServers: this.iceServers });
    this.peer.onicecandidate = (event) => {
      if (event.candidate) this.socket.send("ice-candidate", { candidate: event.candidate });
    };
    const peer = this.peer;
    peer.onconnectionstatechange = () => this.dispatch("connection-state", { state: peer.connectionState });
    this.peer.ontrack = (event) => {
      event.streams[0]?.getTracks().forEach((track) => this.remoteStream.addTrack(track));
      this.dispatch("remote-stream", { stream: this.remoteStream });
    };
    this.peer.ondatachannel = (event) => this.configureDataChannel(event.channel);

    if (this.stream) {
      this.stream.getTracks().forEach((track) => this.peer.addTrack(track, this.stream));
    }

    if (this.role === "camera") {
      this.configureDataChannel(this.peer.createDataChannel("photo-transfer", { ordered: true }));
    }

    return this.peer;
  }

  setStream(stream) {
    this.stream = stream;
    if (!this.peer) return;

    const [videoTrack] = stream.getVideoTracks();
    const sender = this.peer.getSenders().find((item) => item.track?.kind === "video");
    if (sender && videoTrack) {
      sender.replaceTrack(videoTrack);
    } else if (videoTrack) {
      this.peer.addTrack(videoTrack, stream);
    }
  }

  close() {
    this.listeners.abort();
    this.pendingCandidates.length = 0;
    if (this.peer) this.peer.onconnectionstatechange = null;
    this.dataChannel?.close();
    this.peer?.close();
    this.dataChannel = null;
    this.peer = null;
  }

  configureDataChannel(channel) {
    this.dataChannel = channel;
    this.dataChannelReady = new Promise((resolve, reject) => {
      if (channel.readyState === "open") resolve();
      channel.onopen = () => {
        this.dispatch("data-channel-state", { state: "open" });
        resolve();
      };
      channel.onerror = () => reject(new Error("Photo transfer channel failed."));
    });
    channel.onclose = () => this.dispatch("data-channel-state", { state: "closed" });
    channel.onmessage = (event) => {
      try {
        this.dispatch("data-message", { message: JSON.parse(event.data) });
      } catch {
        this.dispatch("data-message", { message: { type: "invalid-data-message" } });
      }
    };
  }

  async sendDataMessage(message) {
    if (!this.dataChannel) throw new Error("Photo transfer channel is not available yet.");
    await this.dataChannelReady;
    this.dataChannel.send(JSON.stringify(message));
  }

  on(type, listener) {
    this.addEventListener(type, (event) => listener(event.detail));
  }

  dispatch(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}

export function defaultIceServers() {
  const config = window.PHOTOBOOTH_CONFIG?.webrtc ?? {};
  const stunUrls = config.stunUrls ?? ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"];
  const servers = [{ urls: stunUrls }];

  if (config.turnUrls?.length) {
    servers.push({
      urls: config.turnUrls,
      username: config.turnUsername,
      credential: config.turnCredential,
    });
  }

  return servers;
}
