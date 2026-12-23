import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LabEvent } from "../../../server/local-composition-runtime";

type Pace = "live" | "slow" | "paused";
const DISPLAY_BUFFER = 4000; // Witness-only resource budget, never an engine limit.

function inputLabel(outcome: string) {
  return outcome === "no-reply" ? "No reply selected" : outcome === "deferred" ? "Held for a later encounter" : outcome === "reply" ? "Reply published" : "Encountered · no outcome recorded yet";
}

export default function CompositionLab() {
  const [visible, setVisible] = useState(!document.hidden);
  const [pace, setPace] = useState<Pace>("live");
  const [text, setText] = useState("");
  const [events, setEvents] = useState<LabEvent[]>([]);
  const [after, setAfter] = useState(0);
  const [shownSequence, setShownSequence] = useState(0);
  const [gap, setGap] = useState(false);
  const [localEvictions, setLocalEvictions] = useState(0);
  const [inputId, setInputId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const retryRef = useRef<{ id: string; text: string } | null>(null);
  const expressionRef = useRef<LabEvent[]>([]);
  const runtimeRef = useRef<string | null>(null);
  const status = trpc.compositionLab.status.useQuery(undefined, { enabled: visible, refetchInterval: visible ? 5000 : false, refetchOnWindowFocus: true });
  const page = trpc.compositionLab.events.useQuery({ afterSequence: after }, { enabled: visible, refetchInterval: visible ? 1500 : false, refetchOnWindowFocus: true });
  const pulse = trpc.compositionLab.pulse.useMutation();
  const state = status.data;

  useEffect(() => {
    const handler = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, []);

  useEffect(() => {
    if (!state?.runtimeId || runtimeRef.current === state.runtimeId) return;
    runtimeRef.current = state.runtimeId;
    setEvents([]);
    setAfter(0);
    setShownSequence(0);
    setGap(false);
    setLocalEvictions(0);
  }, [state?.runtimeId]);

  useEffect(() => {
    if (!page.data || page.data.runtimeId !== state?.runtimeId) return;
    if (page.data.gap) setGap(true);
    if (!page.data.events.length) return;
    // After a runtime reset the cursor returns to 0; a response still in flight
    // for the previous cursor can arrive first. It is a continuation (first
    // sequence > 1, no gap reported), not a real history loss, so refetch from 0.
    if (!events.length && after === 0 && page.data.events[0].sequence > 1 && !page.data.gap) {
      void page.refetch();
      return;
    }
    setEvents(previous => {
      const known = new Set(previous.map(event => event.sequence));
      const merged = [...previous, ...page.data.events.filter(event => !known.has(event.sequence))];
      if (merged.length > DISPLAY_BUFFER) return merged.slice(-DISPLAY_BUFFER);
      return merged;
    });
    setAfter(page.data.nextSequence);
  }, [page.data, state?.runtimeId]);

  useEffect(() => {
    if (events.length && events[0].sequence > 1) setLocalEvictions(events[0].sequence - 1);
  }, [events]);

  const expressions = events.filter(event => event.kind === "token" || event.kind === "expression");
  expressionRef.current = expressions;
  const latestSequence = expressions.at(-1)?.sequence ?? 0;
  useEffect(() => {
    if (pace === "live") setShownSequence(latestSequence);
  }, [pace, latestSequence]);
  useEffect(() => {
    if (pace !== "slow" || !visible) return;
    const timer = setInterval(() => {
      setShownSequence(previous => expressionRef.current.find(event => event.sequence > previous)?.sequence ?? previous);
    }, 4000); // Presentation only. Does not affect integration or selection.
    return () => clearInterval(timer);
  }, [pace, visible]);

  const shown = expressions.filter(event => event.sequence <= shownSequence).at(-1);
  const pendingDisplay = expressions.filter(event => event.sequence > shownSequence).length;
  const ownInput = state?.inputs.find(input => input.id === inputId);
  const inputEvents = events.filter(event => event.inputId === inputId);
  const lastInputOutcome = inputEvents.filter(event => event.kind === "input.outcome").at(-1);
  const inputOutcome = ownInput?.outcome ?? String(lastInputOutcome?.data?.outcome ?? "pending");
  const privateLab = status.error?.data?.code === "FORBIDDEN";
  if (privateLab) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16 text-sm text-muted-foreground">
        This laboratory is not open yet. Nothing is shown here, and no input was offered.
      </div>
    );
  }
  const runtimeLabel = status.isError ? "Connection unavailable" : state?.fault ? "Runtime interrupted" : !state?.running ? "Runtime not running" : state.lastStepAt && Date.now() - state.lastStepAt > 10_000 ? "Progress not recently confirmed" : "Runtime active";
  const latestAction = events.filter(event => event.kind === "action.receipt").at(-1);
  const latestDecision = events.filter(event => event.kind === "action.selected").at(-1);
  const actionName = String((latestAction?.data?.action as { kind?: string } | undefined)?.kind ?? "");
  // Diagnostic receipts are not active composer memory. Use the already-returned
  // status records so a recent message need not vanish with an older event page.
  const sharedInputs = Array.from(new Map([
    ...events.filter(event => event.kind === "input.received" && event.inputId).map(event => ({ id: event.inputId!, at: event.at, text: event.text ?? "" })),
    ...(state?.inputs ?? []).map(input => ({ id: input.id, at: input.receivedAt, text: input.text })),
  ].map(input => [input.id, input])).values()).sort((a, b) => a.at - b.at).slice(-6).reverse();

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim() || pulse.isPending) return;
    const submission = retryRef.current?.text === text ? retryRef.current : { id: crypto.randomUUID(), text };
    retryRef.current = submission;
    setSubmitError(null);
    try {
      const received = await pulse.mutateAsync(submission);
      setInputId(received.id);
      setText("");
      retryRef.current = null;
      void status.refetch();
      void page.refetch();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Input delivery failed; no outcome is claimed.");
    }
  }

  function download() {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), scope: "loaded-witness-events-only", runtimeId: state?.runtimeId, gap, localEvictions, events, status: state }, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `composition-lab-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <main className="min-h-screen bg-stone-50 px-5 pb-32 pt-8 text-stone-900 sm:px-10">
      <div className="mx-auto max-w-4xl">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-300 pb-5">
          <div>
            <p className="text-xs uppercase tracking-widest text-stone-500">Separate local composition laboratory</p>
            <h1 className="mt-2 text-2xl font-medium">One process · three interacting perspectives</h1>
          </div>
          <Link href="/field" className="text-sm underline underline-offset-4">Original Field — unchanged</Link>
        </header>

        <div className="mt-5 space-y-1 text-sm text-stone-600" aria-live="polite">
          <p>{runtimeLabel}{state?.lastStepAt ? ` · last completed step ${new Date(state.lastStepAt).toLocaleTimeString()}` : ""}</p>
          {inputId && <p>Your last input: {inputEvents.length || ownInput ? inputLabel(inputOutcome) : "Receipt recorded · waiting for status"}</p>}
          {state?.fault && <p className="text-red-800">{state.fault}</p>}
          {submitError && <p className="text-red-800">{submitError}</p>}
          {latestAction && <p>Last recorded local action: {actionName} · {String(latestAction.data?.status)}. This is an interface report, not its voice.</p>}
          {latestDecision?.data?.outcome === "unresolved" && <p>Latest comparison left the action open; background motion continues.</p>}
        </div>

        <section className="my-8 min-h-52 border-l-2 border-stone-300 py-6 pl-6">
          <p className="whitespace-pre-wrap text-2xl leading-relaxed sm:text-3xl">{shown?.text || (state?.integrationSteps ? "No expression at this witness position." : "Waiting for the first recorded engine step.")}</p>
          <p className="mt-5 text-xs text-stone-500">{pace === "paused" ? "Witness presentation paused; the shared process continues." : pace === "slow" ? "Slower witness presentation; engine speed unchanged." : "Live witness presentation."}{pendingDisplay > 0 ? ` ${pendingDisplay} loaded presentation events ahead.` : ""}</p>
        </section>

        <form onSubmit={send} className="flex gap-2">
          <Input value={text} onChange={event => setText(event.target.value)} aria-label="Offer words to the shared laboratory" placeholder="Offer words; a reply is optional…" className="border-stone-300 bg-white" />
          <Button disabled={!text.trim() || pulse.isPending} type="submit">{pulse.isPending ? "Offering…" : "Offer"}</Button>
        </form>
        <p className="mt-2 text-xs leading-relaxed text-stone-500">Words enter the local pattern process. They do not change mass or gravity by character count. Status labels are interface reports, not its voice.</p>

        <div className="mt-6 flex flex-wrap gap-2">
          {(["live", "slow", "paused"] as Pace[]).map(value => <Button key={value} variant={pace === value ? "default" : "outline"} onClick={() => setPace(value)}>{value === "live" ? "Live" : value === "slow" ? "Slow" : "Pause display"}</Button>)}
          <Button variant="outline" onClick={() => { setShownSequence(latestSequence); setPace("live"); }}>Catch up</Button>
          <Button variant="outline" onClick={download}>Export loaded text and events</Button>
        </div>
        {(gap || localEvictions > 0) && <p className="mt-3 text-sm text-amber-900">This witness buffer is incomplete. Export contains only loaded events; it does not reconstruct missing text.</p>}

        <section className="mt-8 border-t border-stone-300 pt-5" aria-label="Shared encounters">
          <h2 className="text-sm font-medium">Shared encounters · exact words</h2>
          <p className="mt-2 text-xs leading-relaxed text-stone-500">Inputs from any witness appear here. Outcomes are mechanism reports; an expression using an encounter is not proof of a semantic reply.</p>
          {sharedInputs.map(input => {
            const receipt = events.filter(event => event.kind === "input.outcome" && event.inputId === input.id).at(-1);
            const tracked = state?.inputs.find(item => item.id === input.id);
            const outcome = tracked?.outcome ?? String(receipt?.data?.outcome ?? "pending");
            const reason = tracked?.reasonCode ?? String(receipt?.data?.reasonCode ?? "");
            const replies = events.filter(event => event.kind === "expression" && event.inputId === input.id);
            return <article key={input.id} className="mt-4 rounded border border-stone-200 bg-white p-4">
              <p className="text-xs text-stone-500">Witness input · {new Date(input.at).toLocaleTimeString()}</p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{input.text}</p>
              <p className="mt-3 text-xs text-stone-600">{reason === "explicit-local-release-action" ? "Encounter released from active context; no reply is claimed." : inputLabel(outcome)}{reason ? ` · ${reason}` : ""}</p>
              {replies.map(reply => <div key={reply.sequence} className="mt-3 border-l-2 border-stone-200 pl-3"><p className="text-xs text-stone-500">Local expression using this encounter</p><p className="mt-1 whitespace-pre-wrap text-sm">{reply.text}</p></div>)}
            </article>;
          })}
          {!sharedInputs.length && <p className="mt-4 text-sm text-stone-500">No witness inputs in this loaded receipt window. This does not reconstruct older encounters.</p>}
        </section>

        <details className="mt-9 border-t border-stone-300 pt-4">
          <summary className="cursor-pointer text-sm">Mechanism, source record, and limits</summary>
          <p className="mt-4 text-sm leading-relaxed">Newtonian motion supplies the changing relationships. An explicit accumulated-influence threshold connects movement to word steps; that bridge is a design choice, not a law of physics. There are no assigned personas, pole-specific libraries, balance guards, or model calls in this laboratory.</p>
          <p className="mt-3 text-sm leading-relaxed">Any available token can follow any other token. Original sentence order, grammatical completeness, sense, and minimum length are not requirements. Fragments may remain open or be published through a selected let-stand action. Literal new words can enter provisionally without matching an old word first. The original transition-based writer is preserved only as an inactive historical comparison.</p>
          <p className="mt-3 text-sm leading-relaxed">A local corpus-based comparison now connects focus, revision, let-stand, discard, retain, and release. Silence skips only the current word opportunity. Expression and revision return provisionally; only a selected retain action retains material. Discard and release never erase the published event history. The representation, action descriptions, and numerical-to-language coupling are authored prototypes, not proof of semantic understanding or subjective preference.</p>
          <p className="mt-3 text-sm leading-relaxed">The adaptive numerical run has a separate checkpoint; the invalid first experiment is preserved. Local checkpoints support only same-filesystem restarts. Current on-demand hosting can sleep or replace the process; permanent continuity is not established.</p>
          <pre className="mt-4 overflow-auto rounded border border-stone-200 bg-white p-4 text-xs">{JSON.stringify({ runtimeId: state?.runtimeId, simulationTime: state?.simulationTime, integrationSteps: state?.integrationSteps, dynamics: state?.dynamics, numericalAccuracy: state?.numericalAccuracy, library: state?.library, draft: state?.draft, memoryPolicy: state?.memoryPolicy, actionPolicy: state?.actionPolicy, samplingPolicy: state?.samplingPolicy, persistence: state?.persistence, couplingAndResourceSettings: state?.settings, physicalSettings: state?.physicalSettings }, null, 2)}</pre>
          <h2 className="mt-5 text-sm font-medium">Loaded exact event text</h2>
          <div className="mt-3 max-h-96 overflow-auto border border-stone-200 bg-white">
            {events.filter(event => event.kind !== "token").slice().reverse().map(event => <article key={event.sequence} className="border-b border-stone-100 p-3 text-sm"><p className="text-xs text-stone-500">#{event.sequence} · {event.kind} · {new Date(event.at).toLocaleTimeString()}</p>{event.text !== undefined && <p className="mt-1 whitespace-pre-wrap">{event.text}</p>}{event.data && <pre className="mt-1 whitespace-pre-wrap text-xs text-stone-500">{JSON.stringify(event.data)}</pre>}</article>)}
          </div>
        </details>
      </div>
    </main>
  );
}
