import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createPdvCustomerBridgeChannel,
  parsePdvCustomerBridgeEnvelope,
  PDV_CUSTOMER_BRIDGE_STORAGE_KEY,
  publishPdvCustomerBridgeEvent,
  type PdvCustomerBridgeEnvelope,
  type PdvCustomerConfirmationSnapshot,
  type PdvCustomerPixMirrorSnapshot,
  type PdvCustomerSuccessSnapshot,
} from '../lib/pdvCustomerScreenBridge';

const formatMoney = (value: number) => `R$ ${Number(value || 0).toFixed(2)}`;

const TICKET_ART = [
  'from-sky-500/50 via-cyan-300/20 to-transparent',
  'from-emerald-400/45 via-teal-300/15 to-transparent',
  'from-fuchsia-400/35 via-cyan-300/10 to-transparent',
];

export function CustomerConfirmationScreen() {
  const [snapshot, setSnapshot] = useState<PdvCustomerConfirmationSnapshot | null>(null);
  const [pixSnapshot, setPixSnapshot] = useState<PdvCustomerPixMirrorSnapshot | null>(null);
  const [successSnapshot, setSuccessSnapshot] = useState<PdvCustomerSuccessSnapshot | null>(null);
  const bridgeRef = useRef<BroadcastChannel | null>(null);
  const seenEventsRef = useRef<Set<string>>(new Set());

  const consumeEnvelope = useCallback((envelope: PdvCustomerBridgeEnvelope | null) => {
    if (!envelope || seenEventsRef.current.has(envelope.eventId)) return;
    seenEventsRef.current.add(envelope.eventId);

    if (envelope.payload.type === 'REQUEST_CONFIRMATION') {
      setSnapshot(envelope.payload.snapshot);
      return;
    }

    if (envelope.payload.type === 'SHOW_PIX') {
      setSuccessSnapshot(null);
      setPixSnapshot(envelope.payload.snapshot);
      return;
    }

    if (envelope.payload.type === 'SHOW_SUCCESS') {
      setSnapshot(null);
      setPixSnapshot(null);
      setSuccessSnapshot(envelope.payload.snapshot);
      return;
    }

    if (envelope.payload.type === 'CLEAR_CONFIRMATION') {
      setSnapshot(null);
      setSuccessSnapshot(null);
      return;
    }

    if (envelope.payload.type === 'CLEAR_PIX') {
      setPixSnapshot(null);
    }
  }, []);

  useEffect(() => {
    const channel = createPdvCustomerBridgeChannel();
    bridgeRef.current = channel;

    const onChannelMessage = (event: MessageEvent) => {
      consumeEnvelope(event.data as PdvCustomerBridgeEnvelope);
    };
    channel?.addEventListener('message', onChannelMessage as EventListener);

    const onStorage = (event: StorageEvent) => {
      if (event.key !== PDV_CUSTOMER_BRIDGE_STORAGE_KEY) return;
      consumeEnvelope(parsePdvCustomerBridgeEnvelope(event.newValue));
    };
    window.addEventListener('storage', onStorage);

    const sendReady = () =>
      publishPdvCustomerBridgeEvent(channel, {
        type: 'CUSTOMER_SCREEN_READY',
        ts: Date.now(),
      });

    sendReady();
    const heartbeat = window.setInterval(sendReady, 2000);

    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener('storage', onStorage);
      channel?.removeEventListener('message', onChannelMessage as EventListener);
      channel?.close();
      bridgeRef.current = null;
    };
  }, [consumeEnvelope]);

  const cancelOrder = useCallback(() => {
    if (!snapshot) return;
    publishPdvCustomerBridgeEvent(bridgeRef.current, {
      type: 'CUSTOMER_CONFIRM_RESPONSE',
      sessionId: snapshot.sessionId,
      action: 'cancel',
    });
    setSnapshot(null);
  }, [snapshot]);

  const confirmOrder = useCallback(() => {
    if (!snapshot) return;
    publishPdvCustomerBridgeEvent(bridgeRef.current, {
      type: 'CUSTOMER_CONFIRM_RESPONSE',
      sessionId: snapshot.sessionId,
      action: 'confirm',
    });
    setSnapshot(null);
  }, [snapshot]);

  const entriesCount = useMemo(
    () => (snapshot?.items || []).reduce((acc, item) => acc + Number(item.entriesTotal || item.quantity || 0), 0),
    [snapshot]
  );

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const pixApproved = ['APPROVED', 'PAID', 'AUTHORIZED'].includes(String(pixSnapshot?.status || '').toUpperCase());
  const featuredItem = snapshot?.items?.[0] || null;
  const hasMultipleTypes = (snapshot?.items?.length || 0) > 1;
  const galleryItems = snapshot?.items || [];

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#020816] text-white lg:h-screen lg:overflow-hidden">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_18%,rgba(34,211,238,0.18),transparent_28%),radial-gradient(circle_at_82%_22%,rgba(59,130,246,0.22),transparent_24%),radial-gradient(circle_at_50%_78%,rgba(16,185,129,0.12),transparent_22%),linear-gradient(135deg,#02101f_0%,#051a2f_36%,#020816_100%)]" />
        <div className="absolute inset-y-0 left-[8%] w-px bg-white/10" />
        <div className="absolute inset-y-0 right-[11%] w-px bg-white/10" />
        <div className="absolute left-[-12rem] top-[8%] h-80 w-80 rounded-full bg-cyan-400/20 blur-3xl" />
        <div className="absolute right-[-8rem] top-[18%] h-96 w-96 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="absolute bottom-[-10rem] left-1/3 h-96 w-96 rounded-full bg-emerald-400/10 blur-3xl" />
      </div>

      <div className="relative flex min-h-screen w-full items-stretch p-3 sm:p-4 lg:h-full lg:min-h-0 lg:p-6">
        {successSnapshot ? (
            <div className="flex min-h-[calc(100vh-24px)] w-full items-center justify-center rounded-[28px] border border-white/10 bg-white/[0.04] shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl sm:min-h-[calc(100vh-32px)] lg:h-full lg:min-h-0 lg:rounded-[36px]">
              <div className="grid w-full max-w-6xl gap-4 px-4 py-6 sm:px-8 sm:py-8 lg:grid-cols-[1.04fr_0.96fr] lg:items-stretch lg:gap-6">
                <section className="relative overflow-hidden rounded-[28px] border border-white/10 bg-white/[0.05] p-4 shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl sm:p-6 lg:rounded-[36px] lg:p-7">
                  <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.16),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.12),transparent_24%)]" />
                  <p className="relative text-xs font-semibold uppercase tracking-[0.26em] text-cyan-200 sm:text-sm sm:tracking-[0.34em]">
                    Compra concluída
                  </p>
                  <h1 className="relative mt-3 text-3xl font-black leading-[0.92] text-white sm:text-5xl xl:text-6xl">
                    Tudo certo.
                    <span className="block bg-gradient-to-r from-emerald-200 via-cyan-100 to-white bg-clip-text text-transparent">
                      Sua compra foi aprovada.
                    </span>
                  </h1>
                  <p className="relative mt-4 max-w-lg text-sm leading-relaxed text-slate-300 sm:text-lg xl:text-xl">
                    As memórias mais bonitas da infância costumam nascer em dias assim, quando um passeio em família vira lembrança para a vida toda.
                  </p>

                  <div className="relative mt-6 overflow-hidden rounded-[26px] border border-white/10 bg-slate-950/40 shadow-[0_24px_80px_rgba(2,6,23,0.34)]">
                    {successSnapshot.itemImageUrl ? (
                      <img
                        src={successSnapshot.itemImageUrl}
                        alt={successSnapshot.itemName}
                        className="h-[17rem] w-full object-cover object-center sm:h-[22rem] xl:h-[30rem]"
                      />
                    ) : (
                      <div className={`flex h-[17rem] w-full items-end bg-gradient-to-br ${TICKET_ART[0]} p-5 sm:h-[22rem] sm:p-7 xl:h-[30rem]`}>
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-100/80 sm:text-sm sm:tracking-[0.28em]">
                            Aquário de Ubatuba
                          </p>
                          <p className="mt-2 max-w-xl text-2xl font-black leading-tight text-white sm:text-3xl xl:text-4xl">
                            {successSnapshot.itemName}
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="absolute inset-x-0 top-0 flex items-start justify-end p-3 sm:p-5">
                      <div className="rounded-[18px] border border-emerald-300/25 bg-slate-950/60 px-3 py-2 text-right backdrop-blur-md sm:rounded-[22px] sm:px-4 sm:py-3">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-100 sm:text-[11px] sm:tracking-[0.24em]">Entradas</p>
                        <p className="mt-1 text-2xl font-black text-white sm:text-3xl xl:text-4xl">{successSnapshot.entriesCount}</p>
                      </div>
                    </div>

                    <div className="absolute inset-x-0 bottom-0 bg-[linear-gradient(180deg,rgba(2,8,22,0),rgba(2,8,22,0.85))] p-4 sm:p-6">
                      <p className="max-w-2xl text-xl font-black leading-tight text-white sm:text-2xl xl:text-3xl">
                        {successSnapshot.itemName}
                      </p>
                    </div>
                  </div>
                </section>

                <aside className="flex flex-col overflow-hidden rounded-[28px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] p-4 shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl sm:p-6 lg:rounded-[36px] lg:p-6">
                  <p className="text-xs font-semibold uppercase tracking-[0.26em] text-emerald-200 sm:text-sm sm:tracking-[0.34em]">Aprovação final</p>
                  <h2 className="mt-3 text-2xl font-black leading-[0.95] text-white sm:text-4xl xl:text-5xl">
                    Pedido confirmado.
                  </h2>

                  <div className="mt-5 rounded-[24px] border border-emerald-300/25 bg-[linear-gradient(180deg,rgba(16,185,129,0.18),rgba(6,78,59,0.18))] px-4 py-5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:rounded-[30px] sm:px-6 sm:py-7">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-100 sm:tracking-[0.3em]">Total aprovado</p>
                    <p className="mt-3 text-4xl font-black leading-none text-white sm:mt-4 sm:text-6xl xl:text-7xl">
                      {formatMoney(successSnapshot.total)}
                    </p>
                  </div>

                  <div className="mt-5 grid gap-3">
                    <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Forma de pagamento</p>
                      <p className="mt-2 text-2xl font-black text-cyan-100">{successSnapshot.paymentMethodLabel}</p>
                    </div>
                    <div className="rounded-[24px] border border-white/10 bg-white/[0.04] p-4">
                      <p className="text-sm leading-relaxed text-slate-300">
                        O caixa está concluindo a emissão dos ingressos e comprovantes. Aguarde só um instante.
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center gap-3 rounded-[24px] border border-emerald-300/20 bg-emerald-400/10 p-4 lg:mt-auto">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-emerald-200/25 bg-white/10 text-2xl font-black text-emerald-100">
                      ✓
                    </div>
                    <div>
                      <p className="text-sm font-bold text-white">Compra liberada</p>
                      <p className="mt-1 text-sm leading-relaxed text-emerald-50/90">
                        Em instantes, a tela será atualizada para o próximo pedido.
                      </p>
                    </div>
                  </div>
                </aside>
              </div>
            </div>
        ) : !snapshot ? (
          <div className="flex min-h-[calc(100vh-24px)] w-full items-center justify-center rounded-[28px] border border-white/10 bg-white/[0.04] shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl sm:min-h-[calc(100vh-32px)] lg:h-full lg:min-h-0 lg:rounded-[36px]">
            <div className="max-w-3xl px-6 py-10 text-center sm:px-10">
              <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border border-cyan-300/20 bg-cyan-400/10 text-4xl text-cyan-200 sm:h-24 sm:w-24 sm:text-5xl">
                +
              </div>
              <p className="mt-6 text-xs font-semibold uppercase tracking-[0.32em] text-cyan-200 sm:mt-8 sm:text-sm sm:tracking-[0.38em]">
                Tela do comprador
              </p>
              <h1 className="mt-4 text-3xl font-black leading-none text-white sm:text-5xl xl:text-7xl">
                Aguardando novo pedido
              </h1>
              <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:mt-6 sm:text-xl xl:text-2xl">
                Cada passeio em família pode virar uma lembrança inesquecível. Quando o caixa enviar a venda, você verá aqui a confirmação do próximo momento especial.
              </p>
            </div>
          </div>
        ) : pixSnapshot ? (
          <div className="flex w-full flex-col gap-3 lg:h-full lg:flex-row lg:items-stretch lg:gap-6">
            <section className="relative flex min-h-[28rem] flex-col overflow-hidden rounded-[28px] border border-white/10 bg-white/[0.05] p-4 shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl transition-all duration-500 sm:p-6 lg:h-full lg:min-h-0 lg:flex-[1.08] lg:rounded-[36px] lg:p-8">
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.16),transparent_26%),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.16),transparent_22%)]" />
              <div className="pointer-events-none absolute left-[-6rem] top-10 h-40 w-40 rounded-full bg-cyan-300/10 blur-3xl" />
              <div className="pointer-events-none absolute bottom-[-5rem] right-[-4rem] h-52 w-52 rounded-full bg-blue-400/10 blur-3xl" />
              <div className="relative">
                <p className="text-xs font-semibold uppercase tracking-[0.26em] text-cyan-200 sm:text-sm sm:tracking-[0.34em]">Pagamento instantâneo</p>
                <h1 className="mt-3 text-3xl font-black leading-[0.9] text-white sm:mt-4 sm:text-5xl xl:text-7xl">
                  Escaneie o PIX
                  <span className="block bg-gradient-to-r from-cyan-200 via-sky-100 to-white bg-clip-text text-transparent">
                    e finalize em segundos.
                  </span>
                </h1>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-300 sm:mt-5 sm:text-lg xl:text-xl">
                  Em instantes, esse passeio em família estará confirmado e pronto para virar uma lembrança que seus filhos vão guardar com carinho.
                </p>
              </div>

              <div className="relative mt-5 flex flex-1 items-center justify-center sm:mt-8">
                <div className={`rounded-[24px] border border-cyan-300/20 bg-white/[0.08] p-3 shadow-[0_24px_80px_rgba(2,6,23,0.32)] transition-all duration-500 sm:rounded-[34px] sm:p-6 ${pixApproved ? 'scale-[0.98] opacity-70' : 'animate-[pulse_3.6s_ease-in-out_infinite]'}`}>
                  {pixSnapshot.qrCodeBase64 ? (
                    <img
                      src={pixSnapshot.qrCodeBase64}
                      alt="QR Code PIX"
                      className={`h-[16rem] w-[16rem] rounded-[20px] border border-white/10 bg-white p-3 shadow-[0_16px_40px_rgba(6,182,212,0.12)] sm:h-[24rem] sm:w-[24rem] sm:rounded-[28px] sm:p-4 ${pixApproved ? 'scale-[0.98] opacity-60 transition duration-300' : ''}`}
                    />
                  ) : (
                    <div className="flex h-[16rem] w-[16rem] items-center justify-center rounded-[20px] border border-white/10 bg-white text-base font-semibold text-cyan-900 sm:h-[24rem] sm:w-[24rem] sm:rounded-[28px] sm:text-lg">
                      Gerando QR Code...
                    </div>
                  )}
                </div>

                {pixApproved ? (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="rounded-[24px] border border-emerald-300/30 bg-[linear-gradient(180deg,rgba(16,185,129,0.94),rgba(5,150,105,0.92))] px-6 py-6 text-center text-white shadow-[0_30px_80px_rgba(16,185,129,0.28)] animate-[fadeIn_0.35s_ease-out] sm:rounded-[30px] sm:px-10 sm:py-8">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-white/20 bg-white/15 text-3xl font-black sm:h-20 sm:w-20 sm:text-5xl">
                        ✓
                      </div>
                      <p className="mt-4 text-xs font-semibold uppercase tracking-[0.22em] text-emerald-50 sm:mt-5 sm:text-sm sm:tracking-[0.28em]">
                        Pagamento confirmado
                      </p>
                      <p className="mt-3 text-2xl font-black leading-none sm:text-4xl">
                        Compra aprovada
                      </p>
                      <p className="mt-3 text-sm text-emerald-50/90 sm:text-base">
                        Seu pedido foi aprovado. Aguarde a liberação final da compra.
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>
            </section>

            <aside className="flex flex-col overflow-hidden rounded-[28px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] p-4 shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl transition-all duration-500 sm:p-6 lg:h-full lg:min-h-0 lg:flex-[0.92] lg:rounded-[36px]">
              <p className="text-xs font-semibold uppercase tracking-[0.26em] text-cyan-200 sm:text-sm sm:tracking-[0.34em]">Pagamento PIX</p>
              <h2 className="mt-3 text-2xl font-black leading-[0.95] text-white sm:text-4xl xl:text-5xl">
                Pagamento ao vivo.
              </h2>

              <div className="mt-5 rounded-[24px] border border-emerald-300/25 bg-[linear-gradient(180deg,rgba(16,185,129,0.18),rgba(6,78,59,0.18))] px-4 py-5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:mt-6 sm:rounded-[30px] sm:px-6 sm:py-7">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-100 sm:tracking-[0.3em]">Total a pagar</p>
                <p className="mt-3 text-4xl font-black leading-none text-white sm:mt-4 sm:text-6xl xl:text-7xl">{formatMoney(pixSnapshot.amount)}</p>
              </div>

              <div className="mt-5 grid gap-3">
                <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Titular do pedido</p>
                  <p className="mt-2 text-2xl font-black text-white">Compra em confirmação</p>
                  <p className="mt-2 text-sm text-slate-300">
                    O QR Code aparece nesta tela e no caixa ao mesmo tempo para uma confirmação rápida e tranquila.
                  </p>
                </div>
                {snapshot ? (
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Resumo do pedido</p>
                    <div className="mt-3 space-y-2">
                      {snapshot.items.slice(0, 3).map((item) => (
                        <div key={`${item.name}-${item.quantity}-${item.subtotal}`} className="flex items-center justify-between gap-3 text-sm">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-white">{item.name}</p>
                            <p className="text-slate-400">
                              {item.quantity} unidade(s)
                              {item.ticketsPerUnit > 1 ? ` • ${item.entriesTotal} entradas` : ` • ${item.quantity} entrada(s)`}
                            </p>
                          </div>
                          <p className="shrink-0 font-black text-cyan-100">{formatMoney(item.subtotal)}</p>
                        </div>
                      ))}
                      {snapshot.items.length > 3 ? (
                        <p className="pt-1 text-xs font-semibold uppercase tracking-[0.18em] text-cyan-100">
                          +{snapshot.items.length - 3} item(ns) no resumo completo
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}
                <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Tempo restante</p>
                  <p className="mt-2 text-3xl font-black text-cyan-100">{formatTime(pixSnapshot.timeRemaining)}</p>
                </div>
                {pixSnapshot.qrCodeText ? (
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Código PIX</p>
                    <p className="mt-2 break-all font-mono text-sm leading-relaxed text-slate-200">{pixSnapshot.qrCodeText}</p>
                  </div>
                ) : null}
                <div className="rounded-[24px] border border-cyan-300/20 bg-cyan-400/10 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-100">Status</p>
                  <p className="mt-2 text-base font-bold leading-relaxed text-cyan-50">{pixSnapshot.message}</p>
                </div>
              </div>

              <div className="mt-4 rounded-[24px] border border-white/10 bg-white/[0.05] p-4 lg:mt-auto">
                <p className="text-sm font-semibold text-white">Como concluir</p>
                <p className="mt-2 text-base leading-relaxed text-slate-300">
                  Abra o aplicativo do banco, escaneie o QR Code e aguarde. Em poucos segundos, o passeio estará confirmado.
                </p>
              </div>
            </aside>
          </div>
        ) : (
          <div className="grid w-full gap-3 lg:h-full lg:grid-cols-[1.08fr_0.92fr] lg:gap-5 xl:grid-cols-[1.16fr_0.84fr] xl:gap-6">
            <section className="relative flex min-h-[26rem] flex-col overflow-hidden rounded-[28px] border border-white/10 bg-white/[0.05] p-4 shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl sm:p-6 lg:h-full lg:min-h-0 lg:rounded-[36px] lg:p-6 xl:p-7">
              <div className="flex items-start justify-between gap-4 sm:gap-6">
                <div className="max-w-3xl">
                  <p className="text-xs font-semibold uppercase tracking-[0.26em] text-cyan-200 sm:text-sm sm:tracking-[0.34em]">
                    AquaTicket
                  </p>
                  <h1 className="mt-2 text-3xl font-black leading-[0.92] text-white sm:mt-3 sm:text-4xl lg:text-[2.6rem] xl:text-6xl 2xl:text-7xl">
                    Seu ingresso
                    <span className="block bg-gradient-to-r from-cyan-200 via-sky-100 to-white bg-clip-text text-transparent">
                      em destaque.
                    </span>
                  </h1>
                  <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300 sm:mt-4 sm:text-base lg:text-lg xl:text-xl">
                    Um passeio em família começa em um gesto simples. Confira a imagem e a quantidade antes de confirmar este momento.
                  </p>
                </div>

                <div className="rounded-[20px] border border-white/10 bg-slate-950/40 px-3 py-3 text-right shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:rounded-[28px] sm:px-4 sm:py-3 lg:px-4 lg:py-3 xl:px-5 xl:py-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-200 sm:text-xs sm:tracking-[0.26em]">Entradas</p>
                  <p className="mt-1 text-3xl font-black text-white sm:mt-2 sm:text-4xl xl:text-5xl">{entriesCount}</p>
                </div>
              </div>

              <div className="mt-5 flex flex-1 min-h-0 sm:mt-7">
                <div className="relative flex w-full min-h-0 flex-col overflow-hidden rounded-[24px] border border-white/10 bg-[linear-gradient(160deg,rgba(6,23,44,0.92),rgba(7,16,30,0.82))] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:rounded-[32px] sm:p-4 lg:p-4 xl:p-6">
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.16),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.10),transparent_24%)]" />
                  <div className="relative flex h-full flex-col gap-3 lg:gap-4">
                    <div className="flex flex-1 items-center justify-center">
                      <div className="relative w-full max-w-4xl overflow-hidden rounded-[22px] border border-white/10 bg-slate-950/45 shadow-[0_24px_80px_rgba(2,6,23,0.34)] sm:rounded-[30px]">
                        {featuredItem?.imageUrl ? (
                          <img
                            src={featuredItem.imageUrl}
                            alt={featuredItem.name}
                            className="h-[19rem] w-full object-cover object-center sm:h-[23rem] lg:h-[25rem] xl:h-[32rem]"
                          />
                        ) : (
                          <div className={`flex h-[19rem] w-full items-end bg-gradient-to-br ${TICKET_ART[0]} p-5 sm:h-[23rem] lg:h-[25rem] xl:h-[32rem] sm:p-7`}>
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-100/80 sm:text-sm sm:tracking-[0.28em]">
                                Aquário de Ubatuba
                              </p>
                              <p className="mt-2 max-w-xl text-2xl font-black leading-tight text-white sm:mt-3 sm:text-3xl xl:text-4xl">
                                {featuredItem?.name || 'Ingresso selecionado'}
                              </p>
                            </div>
                          </div>
                        )}

                        <div className="absolute inset-x-0 top-0 flex items-start justify-between p-3 sm:p-5">
                          <div />
                          <div className="rounded-[18px] border border-cyan-300/25 bg-slate-950/60 px-3 py-2 text-right backdrop-blur-md sm:rounded-[22px] sm:px-4 sm:py-3">
                            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-100 sm:text-[11px] sm:tracking-[0.24em]">
                              {featuredItem && featuredItem.ticketsPerUnit > 1 ? 'Entradas' : 'Qtd.'}
                            </p>
                            <p className="mt-1 text-2xl font-black text-white sm:text-3xl xl:text-4xl">
                              {featuredItem ? (featuredItem.ticketsPerUnit > 1 ? featuredItem.entriesTotal : featuredItem.quantity) : 0}
                            </p>
                          </div>
                        </div>

                        <div className="absolute inset-x-0 bottom-0 bg-[linear-gradient(180deg,rgba(2,8,22,0),rgba(2,8,22,0.85))] p-4 sm:p-6">
                          <p className="max-w-2xl text-xl font-black leading-tight text-white sm:text-2xl lg:text-[1.9rem] xl:text-3xl">
                            {featuredItem?.name || 'Ingresso selecionado'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {galleryItems.length > 1 ? (
                      <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-3 2xl:grid-cols-4">
                        {galleryItems.map((item, index) => (
                          <div
                            key={`${item.name}-thumb-${index}`}
                            className={`relative overflow-hidden rounded-[18px] border px-2 py-2 shadow-[0_16px_38px_rgba(2,6,23,0.22)] transition ${
                              index === 0
                                ? 'border-cyan-300/30 bg-cyan-400/10'
                                : 'border-white/10 bg-slate-950/35'
                            }`}
                          >
                            <div className="relative overflow-hidden rounded-[14px] border border-white/10 bg-slate-950/55">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.name}
                                  className="h-20 w-full object-cover object-center sm:h-24 xl:h-20 2xl:h-24"
                                />
                              ) : (
                                <div className={`flex h-20 w-full items-end bg-gradient-to-br ${TICKET_ART[index % TICKET_ART.length]} p-2 sm:h-24 xl:h-20 2xl:h-24`}>
                                  <p className="text-[10px] font-black uppercase tracking-[0.08em] text-white/90 sm:text-[11px]">
                                    Aquário
                                  </p>
                                </div>
                              )}
                              <div className="absolute right-2 top-2 rounded-full border border-cyan-300/20 bg-slate-950/75 px-2 py-1 text-[10px] font-black uppercase tracking-[0.08em] text-cyan-100 backdrop-blur-sm">
                                {item.entriesTotal}
                              </div>
                            </div>
                            <div className="mt-2">
                              <p className="line-clamp-2 text-xs font-black leading-tight text-white sm:text-sm">
                                {item.name}
                              </p>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                <span className="rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-200">
                                  {item.quantity} un.
                                </span>
                                <span className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-cyan-100">
                                  {item.entriesTotal} entr.
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </section>

            <aside className="flex flex-col overflow-hidden rounded-[28px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] p-4 shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl sm:p-6 lg:h-full lg:min-h-0 lg:rounded-[36px] lg:p-5 xl:p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.26em] text-cyan-200 sm:text-sm sm:tracking-[0.34em]">Confirmação final</p>
              <h2 className="mt-3 text-2xl font-black leading-[0.95] text-white sm:text-4xl lg:text-[2.35rem] xl:text-5xl">
                Valor e confirmação.
              </h2>

              <div className="mt-5 rounded-[24px] border border-emerald-300/25 bg-[linear-gradient(180deg,rgba(16,185,129,0.18),rgba(6,78,59,0.18))] px-4 py-5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:mt-6 sm:rounded-[30px] sm:px-6 sm:py-7 lg:px-5 lg:py-6 xl:px-6 xl:py-7">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-100 sm:tracking-[0.3em]">Total do pedido</p>
                <p className="mt-3 text-4xl font-black leading-none text-white sm:mt-4 sm:text-6xl lg:text-5xl xl:text-7xl">{formatMoney(snapshot.total)}</p>
              </div>

              <div className="mt-5 grid gap-3">
                <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Ingressos do pedido</p>
                    <span className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-cyan-100">
                      {snapshot.items.length} tipo(s)
                    </span>
                  </div>
                  <div className="mt-3 space-y-2">
                    {snapshot.items.map((item, index) => (
                      <div
                        key={`${item.name}-${index}`}
                        className="flex items-center justify-between gap-3 rounded-[18px] border border-white/10 bg-slate-950/35 px-3 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-black text-white sm:text-base">{item.name}</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-200 sm:text-xs">
                              {item.quantity} un.
                            </span>
                            <span className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-cyan-100 sm:text-xs">
                              {item.entriesTotal} entrada(s)
                            </span>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="mt-1 text-base font-black text-white sm:text-lg">{formatMoney(item.subtotal)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Forma de pagamento</p>
                  <p className="mt-2 text-2xl font-black text-cyan-100">{snapshot.paymentMethodLabel}</p>
                </div>
                {snapshot.splitInfo ? (
                  <div className="rounded-[24px] border border-cyan-300/20 bg-cyan-400/10 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-100">Pagamento dividido</p>
                    <p className="mt-2 text-base leading-relaxed text-cyan-50">{snapshot.splitInfo}</p>
                  </div>
                ) : null}
                <div className="rounded-[24px] border border-white/10 bg-white/[0.04] p-4">
                  <p className="text-sm leading-relaxed text-slate-300">
                    {hasMultipleTypes
                      ? 'Confira os tipos de ingresso, a quantidade de entradas e o valor total. Se estiver tudo certo, confirme.'
                      : 'Confira a imagem, a quantidade de entradas e o valor total. Se estiver tudo certo, confirme.'}
                  </p>
                </div>
              </div>

              <div className="mt-5 grid gap-3 pt-3 lg:mt-auto lg:pt-5">
                <button
                  type="button"
                  onClick={confirmOrder}
                  className="rounded-[20px] bg-[linear-gradient(135deg,#10b981,#22d3ee)] px-5 py-4 text-lg font-black text-slate-950 shadow-[0_22px_50px_rgba(34,211,238,0.28)] transition hover:-translate-y-0.5 hover:brightness-110 sm:rounded-[24px] sm:px-6 sm:py-6 sm:text-2xl lg:py-5"
                >
                  Confirmar pedido
                </button>
                <button
                  type="button"
                  onClick={cancelOrder}
                  className="rounded-[20px] border border-white/15 bg-white/[0.07] px-5 py-4 text-base font-black text-white transition hover:bg-white/[0.12] sm:rounded-[24px] sm:px-6 sm:py-5 sm:text-xl lg:py-4"
                >
                  Corrigir pedido
                </button>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}


