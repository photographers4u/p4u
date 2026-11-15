"use client";

import { Mic, MicOff } from "lucide-react";
import type * as React from "react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

// Minimal Web Speech API types (not in TypeScript's DOM lib).
type SpeechResultList = ArrayLike<
  ArrayLike<{ transcript: string }> & { isFinal: boolean }
>;
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((event: { resultIndex: number; results: SpeechResultList }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Writes through React's value tracker so controlled and form usage both see it. */
function setTextareaValue(el: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "value",
  )?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Textarea with a mic button that types what you say (Web Speech API).
 * The mic only appears in browsers that support speech recognition.
 */
export function VoiceTextarea({
  className,
  lang = "en-IN",
  ...props
}: React.ComponentProps<"textarea"> & { lang?: string }) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");

  useEffect(() => {
    setSupported(getRecognitionCtor() !== null);
    return () => recognitionRef.current?.stop();
  }, []);

  function stop() {
    recognitionRef.current?.stop();
  }

  function start() {
    const Ctor = getRecognitionCtor();
    const el = textareaRef.current;
    if (!Ctor || !el) return;

    const recognition = new Ctor();
    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let pending = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0]?.transcript ?? "";
        if (result.isFinal) {
          const current = el.value;
          const max =
            el.maxLength > 0 ? el.maxLength : Number.POSITIVE_INFINITY;
          const joined = `${current}${current && !/\s$/.test(current) ? " " : ""}${text.trim()}`;
          setTextareaValue(el, joined.slice(0, max));
        } else {
          pending += text;
        }
      }
      setInterim(pending);
    };
    recognition.onerror = (event) => {
      if (
        event.error === "not-allowed" ||
        event.error === "service-not-allowed"
      ) {
        toast.error("Allow microphone access to speak your details.");
      } else if (event.error !== "no-speech" && event.error !== "aborted") {
        toast.error("Couldn't hear that. Please try again.");
      }
    };
    recognition.onend = () => {
      setListening(false);
      setInterim("");
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
      el.focus();
    } catch {
      recognitionRef.current = null;
    }
  }

  return (
    <div className="relative">
      <Textarea
        ref={textareaRef}
        className={cn(supported && "pr-12", className)}
        {...props}
      />
      {supported && (
        <button
          type="button"
          onClick={listening ? stop : start}
          aria-pressed={listening}
          aria-label={
            listening ? "Stop voice typing" : "Speak instead of typing"
          }
          title={listening ? "Stop" : "Speak instead of typing"}
          className={cn(
            "absolute right-2 bottom-2 flex size-8 items-center justify-center rounded-full transition-colors",
            listening
              ? "bg-red-500 text-white hover:bg-red-600"
              : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900",
          )}
        >
          {listening && (
            <span
              aria-hidden
              className="absolute inset-0 animate-ping rounded-full bg-red-500/40 motion-reduce:hidden"
            />
          )}
          {listening ? (
            <MicOff className="relative size-4" />
          ) : (
            <Mic className="size-4" />
          )}
        </button>
      )}
      {listening && (
        <p
          className="mt-1 truncate text-xs text-muted-foreground"
          aria-live="polite"
        >
          {interim ? `“${interim}”` : "Listening… speak now"}
        </p>
      )}
    </div>
  );
}
