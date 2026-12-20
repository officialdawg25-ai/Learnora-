import { useEffect, useRef, useState } from 'react'
import { isDataSaverOn } from '../../lib/dataSaver'
import type { FormEvent } from 'react'
import { Hand, LoaderCircle, LogOut, MessageSquare, Mic, MicOff, MonitorUp, Video, VideoOff, Wifi, WifiOff } from 'lucide-react'
import { ConnectionState, Room, RoomEvent, Track } from 'livekit-client'
import type { Participant, RemoteTrack, RemoteTrackPublication } from 'livekit-client'
import { supabase } from '../../lib/supabase'
import './LiveClassroom.css'

// Native live classroom. The LiveKit token comes from the livekit-token Edge
// Function, which only issues one when the database says this user may join
// (class membership, joining window, host started). Grants inside the token
// (publish, data, admin) are enforced by LiveKit itself, not by this UI.

type Phase = 'requesting' | 'waiting' | 'connecting' | 'connected' | 'reconnecting' | 'ended' | 'error'
type ChatLine = { id: string; from: string; text: string; at: number }
type Wire = { type: 'chat'; text: string } | { type: 'hand'; raised: boolean }
const enc = new TextEncoder(), dec = new TextDecoder()
const roleOf = (p: Participant) => { try { return JSON.parse(p.metadata || '{}').role as string | undefined } catch { return undefined } }

function Tile({ participant, version, hand }: { participant: Participant; version: number; hand: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  const screen = participant.getTrackPublication(Track.Source.ScreenShare)?.track
  const camera = participant.getTrackPublication(Track.Source.Camera)?.track
  const track = screen ?? camera
  useEffect(() => { const el = ref.current; if (!el || !track) return; track.attach(el); return () => { track.detach(el) } }, [track, version])
  const role = roleOf(participant)
  return <figure className={'lk-tile' + (participant.isSpeaking ? ' speaking' : '')}>
    {track && !track.isMuted ? <video ref={ref} autoPlay playsInline muted={participant.isLocal} /> : <div className="lk-avatar">{(participant.name || '?').slice(0, 1).toUpperCase()}</div>}
    <figcaption>{hand && <Hand size={13} aria-label="Hand raised" />}{participant.name || 'Participant'}{participant.isLocal ? ' (you)' : ''}{role === 'host' ? ' · Educator' : role === 'observer' ? ' · Observer' : ''}{!participant.isMicrophoneEnabled && <MicOff size={12} aria-label="Muted" />}</figcaption>
  </figure>
}

export default function LiveClassroom({ sessionId, title, onLeave }: { sessionId: string; title: string; onLeave: () => void }) {
  const [phase, setPhase] = useState<Phase>('requesting')
  const [message, setMessage] = useState('')
  const [role, setRole] = useState<string>('participant')
  const [canPublish, setCanPublish] = useState(false)
  const [version, setVersion] = useState(0)
  const [mic, setMic] = useState(false), [cam, setCam] = useState(false), [sharing, setSharing] = useState(false)
  const [lowBandwidth, setLowBandwidth] = useState(() => isDataSaverOn())
  const [hands, setHands] = useState<Record<string, boolean>>({})
  const [chat, setChat] = useState<ChatLine[]>([]), [draft, setDraft] = useState(''), [showChat, setShowChat] = useState(true)
  const roomRef = useRef<Room | null>(null), audioRoot = useRef<HTMLDivElement>(null), lowBandwidthRef = useRef(isDataSaverOn())
  const bump = () => setVersion(v => v + 1)

  useEffect(() => {
    let cancelled = false, timer: number | undefined
    async function join() {
      if (!supabase) { setPhase('error'); setMessage('Learnora is not connected to its service.'); return }
      setPhase('requesting')
      const { data, error } = await supabase.functions.invoke('livekit-token', { body: { session_id: sessionId } })
      if (cancelled) return
      if (error || !data?.token) {
        let body: any = data
        try { body = body ?? await (error as any)?.context?.json?.() } catch { /* no body */ }
        if (body?.reason === 'waiting_for_host' || body?.reason === 'not_open_yet') {
          setPhase('waiting'); setMessage(body.reason === 'not_open_yet' && body.opens_at ? `This class opens at ${new Date(body.opens_at).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}.` : 'Waiting for the educator to start the class. You will be let in automatically.')
          timer = window.setTimeout(join, 10000); return
        }
        setPhase('error'); setMessage(body?.error || error?.message || 'The class could not be joined.'); return
      }
      setRole(data.role); setCanPublish(Boolean(data.can_publish)); setPhase('connecting')
      const room = new Room({ adaptiveStream: true, dynacast: true })
      roomRef.current = room
      room
        .on(RoomEvent.ConnectionStateChanged, s => { setPhase(s === ConnectionState.Connected ? 'connected' : s === ConnectionState.Reconnecting || s === ConnectionState.SignalReconnecting ? 'reconnecting' : s === ConnectionState.Disconnected ? 'ended' : 'connecting') })
        .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => { if (track.kind === Track.Kind.Audio && audioRoot.current) audioRoot.current.appendChild(track.attach()); bump() })
        .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => { track.detach().forEach(el => el.remove()); bump() })
        .on(RoomEvent.TrackMuted, bump).on(RoomEvent.TrackUnmuted, bump).on(RoomEvent.ActiveSpeakersChanged, bump)
        .on(RoomEvent.ParticipantConnected, bump).on(RoomEvent.ParticipantDisconnected, p => { setHands(h => { const n = { ...h }; delete n[p.identity]; return n }); bump() })
        .on(RoomEvent.LocalTrackPublished, bump).on(RoomEvent.LocalTrackUnpublished, bump)
        .on(RoomEvent.TrackPublished, (pub: RemoteTrackPublication) => { if (pub.kind === Track.Kind.Video) pub.setSubscribed(!lowBandwidthRef.current); bump() })
        .on(RoomEvent.DataReceived, (payload, participant) => {
          if (!participant) return
          let msg: Wire; try { msg = JSON.parse(dec.decode(payload)) } catch { return }
          if (msg.type === 'chat' && typeof msg.text === 'string') setChat(c => [...c.slice(-199), { id: crypto.randomUUID(), from: participant.name || 'Participant', text: msg.text.slice(0, 1000), at: Date.now() }])
          if (msg.type === 'hand') setHands(h => ({ ...h, [participant.identity]: Boolean(msg.raised) }))
        })
        .on(RoomEvent.Disconnected, () => setPhase('ended'))
      try {
        await room.connect(data.server_url, data.token)
        if (cancelled) { void room.disconnect(); return }
        await room.startAudio().catch(() => undefined)
        setPhase('connected'); bump()
      } catch (e) { setPhase('error'); setMessage('Could not connect to the classroom. Check your internet connection and try again.') }
    }
    void join()
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); void roomRef.current?.disconnect() }
  }, [sessionId])

  function toggleLowBandwidth() {
    const next = !lowBandwidth; setLowBandwidth(next); lowBandwidthRef.current = next
    roomRef.current?.remoteParticipants.forEach(p => p.trackPublications.forEach(pub => { if (pub.kind === Track.Kind.Video) (pub as RemoteTrackPublication).setSubscribed(!next) }))
    bump()
  }
  async function toggle(kind: 'mic' | 'cam' | 'screen') {
    const lp = roomRef.current?.localParticipant; if (!lp || !canPublish) return
    try {
      if (kind === 'mic') { await lp.setMicrophoneEnabled(!mic); setMic(!mic) }
      if (kind === 'cam') { await lp.setCameraEnabled(!cam); setCam(!cam) }
      if (kind === 'screen') { await lp.setScreenShareEnabled(!sharing); setSharing(!sharing) }
    } catch { setMessage(kind === 'screen' ? 'Screen sharing was not started.' : 'Allow microphone and camera access in your browser to take part.') }
    bump()
  }
  async function send(w: Wire) { const lp = roomRef.current?.localParticipant; if (!lp || !canPublish) return; await lp.publishData(enc.encode(JSON.stringify(w)), { reliable: true }) }
  async function raiseHand() { const lp = roomRef.current?.localParticipant; if (!lp) return; const next = !hands[lp.identity]; setHands(h => ({ ...h, [lp.identity]: next })); await send({ type: 'hand', raised: next }) }
  async function sendChat(e: FormEvent) { e.preventDefault(); const text = draft.trim().slice(0, 1000); if (!text) return; setDraft(''); setChat(c => [...c, { id: crypto.randomUUID(), from: 'You', text, at: Date.now() }]); await send({ type: 'chat', text }) }
  function leave() { void roomRef.current?.disconnect(); onLeave() }

  const room = roomRef.current
  const people: Participant[] = room && phase !== 'requesting' && phase !== 'waiting' ? [room.localParticipant, ...Array.from(room.remoteParticipants.values())] : []
  const raised = people.filter(p => hands[p.identity])

  return <section className="lk-classroom" aria-label={`Live class: ${title}`}>
    <header className="lk-header"><div><p className="eyebrow">LIVE CLASS · {role === 'host' ? 'YOU ARE HOSTING' : role === 'observer' ? 'OBSERVING (VIEW ONLY)' : 'PARTICIPANT'}</p><h1>{title}</h1></div>
      <span className={'lk-state lk-' + phase}>{phase === 'connected' ? <Wifi size={14} /> : phase === 'reconnecting' ? <WifiOff size={14} /> : <LoaderCircle size={14} />}{({ requesting: 'Checking access…', waiting: 'Waiting room', connecting: 'Connecting…', connected: 'Connected', reconnecting: 'Reconnecting…', ended: 'Left the class', error: 'Unable to join' } as Record<Phase, string>)[phase]}</span></header>
    {(phase === 'waiting' || phase === 'error' || phase === 'ended' || phase === 'requesting') ? <div className="lk-message"><p>{phase === 'ended' ? 'You have left this class.' : phase === 'requesting' ? 'Checking that you are enrolled and that the class is open…' : message}</p><button className="button button-outline" onClick={onLeave}>Back to classes</button></div> : <>
      {raised.length > 0 && role === 'host' && <p className="lk-hands"><Hand size={14} /> Raised hands: {raised.map(p => p.name || 'Participant').join(', ')}</p>}
      <div className="lk-body"><div className={'lk-grid' + (lowBandwidth ? ' audio-only' : '')}>{people.map(p => <Tile key={p.identity} participant={p} version={version} hand={Boolean(hands[p.identity])} />)}</div>
        {showChat && <aside className="lk-chat" aria-label="Class chat"><div className="lk-chat-lines" aria-live="polite">{chat.length === 0 ? <p className="muted">Messages in this class are visible to everyone in the room and are not saved after the class.</p> : chat.map(l => <p key={l.id}><strong>{l.from}</strong> {l.text}</p>)}</div>
          {canPublish ? <form onSubmit={sendChat}><input maxLength={1000} value={draft} onChange={e => setDraft(e.target.value)} placeholder="Message the class" aria-label="Chat message" /><button className="button button-dark small">Send</button></form> : <p className="muted">Observers can watch and listen but cannot speak or chat.</p>}</aside>}</div>
      <div className="lk-controls" role="toolbar" aria-label="Classroom controls">
        {canPublish && <button onClick={() => void toggle('mic')} aria-pressed={mic}>{mic ? <Mic size={17} /> : <MicOff size={17} />}{mic ? 'Mute' : 'Unmute'}</button>}
        {canPublish && <button onClick={() => void toggle('cam')} aria-pressed={cam}>{cam ? <Video size={17} /> : <VideoOff size={17} />}{cam ? 'Stop video' : 'Start video'}</button>}
        {role === 'host' && <button onClick={() => void toggle('screen')} aria-pressed={sharing}><MonitorUp size={17} />{sharing ? 'Stop sharing' : 'Share screen'}</button>}
        {canPublish && role !== 'host' && <button onClick={() => void raiseHand()} aria-pressed={Boolean(room && hands[room.localParticipant.identity])}><Hand size={17} />{room && hands[room.localParticipant.identity] ? 'Lower hand' : 'Raise hand'}</button>}
        <button onClick={() => setShowChat(s => !s)} aria-pressed={showChat}><MessageSquare size={17} />Chat</button>
        <button onClick={toggleLowBandwidth} aria-pressed={lowBandwidth}><WifiOff size={17} />{lowBandwidth ? 'Show video' : 'Audio only'}</button>
        <button className="lk-leave" onClick={leave}><LogOut size={17} />Leave</button>
      </div>
      {message && phase === 'connected' && <p className="lk-note" role="status">{message}</p>}
    </>}
    <div ref={audioRoot} hidden />
  </section>
}
