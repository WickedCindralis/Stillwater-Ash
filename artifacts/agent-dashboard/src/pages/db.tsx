import { useListChatAudio } from "@workspace/api-client-react";
import { ArrowLeft, Database, Download, Loader2, RefreshCw } from "lucide-react";
import { Link } from "wouter";

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormatter.format(date);
}

export default function ChatAudioPage() {
  const audioQuery = useListChatAudio({ request: { credentials: "include" } });

  return (
    <main className="h-full overflow-y-auto bg-gradient-to-b from-black via-[#100c08] to-black text-white">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-8 sm:py-10">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-gold/65 transition-colors hover:text-gold"
          data-testid="link-db-home"
        >
          <ArrowLeft className="h-4 w-4" />
          Stillwater
        </Link>

        <header className="mt-8 rounded-3xl border border-gold/25 bg-[#15100a]/85 px-5 py-8 shadow-[0_22px_70px_rgba(0,0,0,0.35)] sm:px-9 sm:py-10">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <div>
              <div className="mb-4 flex items-center gap-2 text-[10px] uppercase tracking-[0.28em] text-gold/55">
                <Database className="h-4 w-4" />
                Stillwater · database archive
              </div>
              <h1 className="font-serif text-5xl leading-none text-gold sm:text-6xl" data-testid="text-db-title">
                Chat Audio
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-6 text-white/55">
                Rowan’s audio saved with private chat messages, in chronological order.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void audioQuery.refetch()}
              disabled={audioQuery.isFetching}
              className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-full border border-gold/30 px-4 text-xs tracking-wide text-gold/80 transition-colors hover:border-gold/60 hover:bg-gold/5 disabled:cursor-wait disabled:opacity-50 sm:self-auto"
              data-testid="button-refresh-db-audio"
            >
              {audioQuery.isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Refresh
            </button>
          </div>
          <div className="mt-7 border-t border-gold/15 pt-4 text-[11px] uppercase tracking-[0.17em] text-white/35" data-testid="text-db-audio-count">
            {audioQuery.data ? `${audioQuery.data.length} ${audioQuery.data.length === 1 ? "record" : "records"}` : "Private audio archive"}
            <span className="px-2 text-gold/35">/</span>
            Oldest first
          </div>
        </header>

        {audioQuery.isLoading ? (
          <section className="mt-7 flex items-center justify-center gap-2 rounded-2xl border border-gold/10 bg-[#100d09] px-4 py-12 text-sm text-white/45" aria-label="Loading chat audio" data-testid="loading-db-audio">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading saved audio…
          </section>
        ) : audioQuery.isError ? (
          <section className="mt-7 rounded-2xl border border-red-900/60 bg-[#180e0b] p-6 text-center sm:p-8" data-testid="state-db-audio-error">
            <p className="font-serif text-2xl text-gold">The archive is out of reach.</p>
            <p className="mt-2 text-sm text-white/55">Stillwater could not retrieve the saved chat audio. Try again in a moment.</p>
            <button
              type="button"
              onClick={() => void audioQuery.refetch()}
              className="mt-5 text-xs text-gold hover:text-white"
              data-testid="button-retry-db-audio"
            >
              Try again
            </button>
          </section>
        ) : audioQuery.data?.length ? (
          <section className="mt-7 space-y-4" aria-label="Saved chat audio" data-testid="list-db-audio">
            {audioQuery.data.map((entry, index) => (
              <article
                key={entry.messageId}
                className="rounded-2xl border border-gold/20 bg-[#100d09]/95 p-5 sm:p-6"
                data-testid={`card-db-audio-${entry.messageId}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-gold/45">
                      Record {String(index + 1).padStart(2, "0")} · Message {entry.messageId}
                    </p>
                    <time className="mt-2 block text-xs text-white/60" dateTime={entry.messageCreatedAt} data-testid={`text-db-audio-date-${entry.messageId}`}>
                      {formatDate(entry.messageCreatedAt)}
                    </time>
                  </div>
                  <a
                    href={`/api/messages/${entry.messageId}/audio`}
                    download={`ash-chat-${entry.messageId}.mp3`}
                    className="inline-flex items-center gap-2 rounded-full border border-gold/25 px-3 py-2 text-xs text-gold/80 transition hover:border-gold/55 hover:bg-gold/5"
                    data-testid={`link-download-db-audio-${entry.messageId}`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download MP3
                  </a>
                </div>
                <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-6 text-white/70" data-testid={`text-db-audio-preview-${entry.messageId}`}>
                  {entry.contentPreview || "(Empty chat message)"}
                </p>
                <audio
                  className="mt-4 w-full"
                  controls
                  preload="none"
                  src={`/api/messages/${entry.messageId}/audio`}
                  data-testid={`audio-db-record-${entry.messageId}`}
                >
                  Your browser does not support audio playback.
                </audio>
              </article>
            ))}
          </section>
        ) : (
          <section className="mt-7 rounded-2xl border border-gold/10 bg-[#100d09] px-5 py-12 text-center" data-testid="state-db-audio-empty">
            <p className="font-serif text-2xl text-gold">No saved chat audio yet.</p>
            <p className="mt-2 text-sm text-white/45">Audio will appear here after it has been saved to a Rowan chat message.</p>
          </section>
        )}
      </div>
    </main>
  );
}
