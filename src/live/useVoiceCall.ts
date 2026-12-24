import { useEffect, useRef } from 'react';
import type { LiveBridge } from './live-types';
export type Levels = { mic: number; voice: number };
type Call = { id: number; opened: boolean; stream?: MediaStream; peer?: RTCPeerConnection; channel?: RTCDataChannel; speaker?: HTMLAudioElement; audio?: AudioContext; mic?: AnalyserNode; voice?: AnalyserNode };
const BLOCKED = ['NotAllowedError', 'SecurityError', 'NotReadableError'], samples = new Float32Array(512);

function loudness(ear?: AnalyserNode) {
  if (!ear) return 0;
  ear.getFloatTimeDomainData(samples); let sum = 0; for (const value of samples) sum += value * value;
  return Math.min(1, Math.sqrt(sum / samples.length) * 5);
}
function listenTo(call: Call, stream: MediaStream) {
  try { const audio = call.audio ??= new AudioContext(), ear = audio.createAnalyser(); ear.fftSize = 512; audio.createMediaStreamSource(stream).connect(ear); void audio.resume().catch(() => {}); return ear; } catch { return undefined; }
}
function letGo(call: Call) {
  call.stream?.getTracks().forEach(track => track.stop());
  if (call.channel) call.channel.onclose = null; if (call.peer) call.peer.onconnectionstatechange = null;
  call.channel?.close(); call.peer?.close(); if (call.speaker) call.speaker.srcObject = null; void call.audio?.close().catch(() => {});
}

// Carries the sound of one talk. What is said and done is decided in the main process.
export function useVoiceCall(bridge: LiveBridge, muted: boolean) {
  const current = useRef<Call | null>(null), silent = useRef(muted); silent.current = muted;
  useEffect(() => { current.current?.stream?.getAudioTracks().forEach(track => { track.enabled = !muted; }); }, [muted]);
  useEffect(() => {
    const stop = () => { const call = current.current; current.current = null; if (call) letGo(call); };
    async function start(id: number) {
      stop(); const call: Call = current.current = { id, opened: false }, live = () => current.current === call;
      const over = (action: 'failed' | 'lost', reason?: string) => { if (!live()) return; stop(); bridge.send(action, reason ? { id, reason } : { id }); };
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (!live()) { stream.getTracks().forEach(track => track.stop()); return; }
        call.stream = stream; stream.getAudioTracks().forEach(track => { track.enabled = !silent.current; });
      } catch (error) { const { name } = error as Error; return over('failed', BLOCKED.includes(name) ? 'microphone' : name === 'NotFoundError' ? 'missing' : 'connection'); }
      try {
        const peer = call.peer = new RTCPeerConnection(), channel = call.channel = peer.createDataChannel('oai-events'), stream = call.stream!;
        call.mic = listenTo(call, stream); stream.getTracks().forEach(track => peer.addTrack(track, stream));
        peer.ontrack = ({ streams: [voice] }) => { if (!voice || !live()) return; const speaker = call.speaker = new Audio(); speaker.autoplay = true; speaker.srcObject = voice; void speaker.play().catch(() => {}); call.voice = listenTo(call, voice); };
        channel.onopen = () => { if (live()) { call.opened = true; bridge.send('opened', { id }); } };
        channel.onmessage = ({ data }) => { if (live() && typeof data === 'string') bridge.send('event', { id, data }); };
        const broken = () => over(call.opened ? 'lost' : 'failed', call.opened ? undefined : 'connection'); channel.onclose = broken;
        // A short gap often heals by itself.
        peer.onconnectionstatechange = () => { if (peer.connectionState === 'failed') broken(); else if (peer.connectionState === 'disconnected') setTimeout(() => { if (peer.connectionState === 'disconnected') broken(); }, 8000); };
        await peer.setLocalDescription(await peer.createOffer()); const answer = await bridge.dial(id, peer.localDescription!.sdp); if (!live()) return;
        if (!answer) return stop();   // The main process already knows why.
        await peer.setRemoteDescription({ type: 'answer', sdp: answer });
      } catch { over('failed', 'connection'); }
    }
    const offs = [bridge.onCall(id => void start(id)), bridge.onHang(stop), bridge.onSend(event => { const channel = current.current?.channel; if (channel?.readyState === 'open') channel.send(event); })];
    return () => { offs.forEach(off => off()); stop(); };
  }, [bridge]);
  return useRef((): Levels => ({ mic: silent.current ? 0 : loudness(current.current?.mic), voice: loudness(current.current?.voice) })).current;
}
