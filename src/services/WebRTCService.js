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
    this.bindSocket();
  }

  bindSocket() {
    this.socket.on("webrtc-offer", async ({ offer }) => {
      await this.ensurePeer();
      await this.peer.setRemoteDescription(offer);
      const answer = await this.peer.createAnswer();
      await this.peer.setLocalDescription(answer);
      this.socket.send("webrtc-answer", { answer });
    });

    this.socket.on("webrtc-answer", async ({ answer }) => {
      if (!this.peer) return;
      await this.peer.setRemoteDescription(answer);
    });

    this.socket.on("ice-candidate", async ({ candidate }) => {
      if (!candidate) return;
      await this.ensurePeer();
      try {
        await this.peer.addIceCandidate(candidate);
      } catch {
        this.dispatch("connection-state", { state: "candidate-error" });
      }
    });
  }

  async startCaller() {
    await this.ensurePeer();
    const offer = await this.peer.createOffer({ offerToReceiveVideo: this.role === "booth" });
    await this.peer.setLocalDescription(offer);
    this.socket.send("webrtc-offer", { offer });
  }

  async ensurePeer() {
    if (this.peer) return this.peer;

    this.peer = new RTCPeerConnection({ iceServers: this.iceServers });
    this.peer.onicecandidate = (event) => {
      if (event.candidate) this.socket.send("ice-candidate", { candidate: event.candidate });
    };
    this.peer.onconnectionstatechange = () => {
      this.dispatch("connection-state", { state: this.peer.connectionState });
    };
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
