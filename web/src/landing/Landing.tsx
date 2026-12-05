// The landing page: a short scroll story with Mars on the right, leading into the demo at /demo.
// Colors, radius and font come from the app's theme tokens (web/src/index.css).
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, ChevronDown } from '@untitledui/icons'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { RoutingDiagram, type LinkState } from './Routing'

const Mars = lazy(() => import('./Mars'))

const DEMO = '/demo'

const BEATS: { n: string; title: ReactNode; text: string }[] = [
  { n: '01', title: 'The camera watches', text: "A webcam sees the crew member's hands as they work." },
  { n: '02', title: 'One yes or no question', text: 'For each step, the AI answers one question from a written protocol. It never invents medical instructions.' },
  {
    n: '03',
    title: (
      <>
        <span className="text-pass">Pass</span> or <span className="text-fix">Fix</span>
      </>
    ),
    text: 'PASS moves to the next step. FIX says what to correct.',
  },
  { n: '04', title: 'Twice wrong, stop', text: 'If the same step fails twice, the coach says stop and get help.' },
]

const STATES: { id: LinkState; name: string; text: string }[] = [
  { id: 'connected', name: 'Connected', text: 'Link up. Each check goes to the cloud vision model and comes back in about a second.' },
  { id: 'degraded', name: 'Degraded', text: 'The cloud stops answering. The same check runs again on the laptop.' },
  { id: 'offline', name: 'Offline', text: 'No network, or the Mars switch is on. The vision model on the laptop answers every check.' },
]

const RECORD: [string, string][] = [
  ['Photos', 'Every check, with its photo'],
  ['Findings', 'What the AI saw, and where it looked'],
  ['Actions', 'What the crew did, step by step'],
  ['Tourniquet', 'The time it went on'],
  ['Delay', '20 minutes, one way'],
]

// Size classes go after this, each with its own leading (tailwind-merge drops a leading set before a size).
const headline = 'font-bold uppercase tracking-[0.02em]'
const eyebrow = 'text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground'
const gutter = 'px-6 md:px-[6vw]'

function DemoButton({ className }: { className?: string }) {
  return (
    <Button
      asChild
      variant="ghost"
      className={cn(
        'h-14 gap-3 rounded-lg border border-foreground bg-transparent px-7 text-[15px] font-bold tracking-[0.14em] text-foreground uppercase hover:bg-foreground hover:text-background focus-visible:ring-foreground/60 [&_svg:not([class*=size-])]:size-5',
        className,
      )}
    >
      <a href={DEMO}>
        View demo
        <ArrowRight />
      </a>
    </Button>
  )
}

export default function Landing() {
  const fillRef = useRef<HTMLSpanElement>(null)
  const routingRef = useRef<HTMLElement>(null)
  const [done, setDone] = useState(false)
  const [link, setLink] = useState(0)

  // One scroll handler drives the progress bar, its end state and the routing state.
  useEffect(() => {
    let raf = 0
    const update = () => {
      raf = 0
      const doc = document.documentElement
      const max = doc.scrollHeight - window.innerHeight
      const y = window.scrollY
      const end = max <= 0 || y >= max - 2
      if (fillRef.current) fillRef.current.style.transform = `scaleX(${end ? 1 : Math.min(1, y / Math.max(1, max))})`
      setDone(end)
      const r = routingRef.current?.getBoundingClientRect()
      if (r) {
        const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - window.innerHeight)))
        setLink(p < 1 / 3 ? 0 : p < 2 / 3 ? 1 : 2)
      }
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  const state = STATES[link]

  return (
    <>
      {/* Scroll progress. At the very end it becomes the way into the demo. */}
      <a
        href={DEMO}
        tabIndex={done ? 0 : -1}
        aria-hidden={!done}
        className={cn(
          'fixed inset-x-0 top-0 z-50 block overflow-hidden transition-[height] duration-500 ease-[var(--ease-out-strong)] focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-background',
          done ? 'h-12' : 'pointer-events-none h-[3px]',
        )}
      >
        <span
          ref={fillRef}
          className={cn('absolute inset-0 origin-left transition-colors duration-500', done ? 'bg-pass' : 'bg-foreground')}
          style={{ transform: 'scaleX(0)' }}
        />
        <span
          className={cn(
            'relative flex h-full items-center justify-center gap-2 text-[15px] font-bold tracking-[0.16em] text-background uppercase transition-opacity duration-300',
            done ? 'opacity-100 delay-200' : 'opacity-0',
          )}
        >
          View demo
          <ArrowRight className="size-5" />
        </span>
      </a>

      <Suspense fallback={null}>
        <Mars />
      </Suspense>

      <main className="relative z-10">
        {/* Hero */}
        <section data-scene="hero" className={cn('relative flex min-h-svh flex-col', gutter)}>
          <nav className="flex items-center justify-between pt-8 pb-4">
            <span className="text-base font-bold tracking-[0.18em] uppercase">Flight Surgeon</span>
            <div className="hidden items-center gap-8 md:flex">
              {[
                ['How it works', '#how'],
                ['Routing', '#routing'],
                ['Earth link', '#earth'],
              ].map(([name, href]) => (
                <a key={href} href={href} className="text-sm font-semibold tracking-[0.14em] text-muted-foreground uppercase transition-colors hover:text-foreground">
                  {name}
                </a>
              ))}
            </div>
          </nav>
          <div className="flex max-w-[640px] flex-1 flex-col justify-center gap-8 py-16">
            <p className={eyebrow}>A care coach for Mars</p>
            <h1 className={cn(headline, 'text-[clamp(56px,8vw,128px)] leading-[0.92]')}>
              Flight
              <br />
              Surgeon
            </h1>
            <p className="max-w-[30ch] text-[clamp(20px,1.7vw,26px)] leading-snug">Hands-on care, coached step by step, when Earth is 20 minutes away.</p>
            <DemoButton className="self-start" />
          </div>
          <a href="#how" className="flex items-center gap-2 self-start pb-10 text-sm font-semibold tracking-[0.14em] text-muted-foreground uppercase hover:text-foreground">
            Scroll
            <ChevronDown className="size-4" />
          </a>
        </section>

        {/* How it works */}
        <section id="how" data-scene="how" className={cn('flex min-h-svh items-center py-24', gutter)}>
          <div className="flex w-full max-w-[620px] flex-col gap-10">
            <div className="flex flex-col gap-5">
              <p className={eyebrow}>How it works</p>
              <h2 className={cn(headline, 'text-[clamp(40px,4.6vw,68px)] leading-[1.02]')}>One step. One question.</h2>
            </div>
            <ol className="flex flex-col">
              {BEATS.map(b => (
                <li key={b.n} className="grid grid-cols-[3rem_1fr] gap-x-4 gap-y-1 border-t border-border py-5 last:border-b">
                  <span className="pt-0.5 text-sm font-semibold tracking-[0.1em] text-muted-foreground tabular-nums">{b.n}</span>
                  <div className="flex flex-col gap-1.5">
                    <h3 className="text-lg font-bold tracking-[0.08em] uppercase">{b.title}</h3>
                    <p className="text-lg leading-snug text-muted-foreground">{b.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Routing: pinned while the link goes from connected to degraded to offline */}
        <section id="routing" ref={routingRef} data-scene="routing" className="relative h-[340vh]">
          <div className={cn('sticky top-0 flex h-svh flex-col justify-center gap-4 overflow-hidden py-6 md:gap-6 md:py-10', gutter)}>
            <div className="flex flex-col gap-5">
              <p className={cn(eyebrow, 'max-md:hidden')}>Routing</p>
              <h2 className={cn(headline, 'max-w-[14ch] text-[clamp(32px,3.6vw,54px)] leading-[1.02]')}>Works with or without a link</h2>
            </div>
            <div className="w-full max-w-[min(760px,52vw)] max-md:max-w-none">
              <ol className="mb-4 flex gap-6 md:mb-6 md:gap-10" aria-label="Link state">
                {STATES.map((s, i) => (
                  <li
                    key={s.id}
                    aria-current={i === link ? 'step' : undefined}
                    className={cn(
                      'flex flex-col gap-2 border-t-2 pt-3 text-sm font-semibold tracking-[0.14em] uppercase transition-colors duration-500',
                      i === link ? 'border-foreground text-foreground' : 'border-border text-muted-foreground',
                    )}
                  >
                    <span className="tabular-nums">0{i + 1}</span>
                    {s.name}
                  </li>
                ))}
              </ol>
              <RoutingDiagram state={state.id} />
              <p className="mt-4 min-h-[2.8em] max-w-[46ch] text-lg leading-snug md:mt-6 md:text-xl" aria-live="polite">
                {state.text}
              </p>
              <p className="mt-3 text-sm font-semibold tracking-[0.14em] text-muted-foreground uppercase">Either way, every photo and finding is queued for Earth</p>
            </div>
          </div>
        </section>

        {/* Earth link */}
        <section id="earth" data-scene="earth" className={cn('flex min-h-svh items-center py-24', gutter)}>
          <div className="flex w-full max-w-[600px] flex-col gap-10">
            <div className="flex flex-col gap-5">
              <p className={eyebrow}>Earth link</p>
              <h2 className={cn(headline, 'text-[clamp(40px,4.6vw,68px)] leading-[1.02]')}>Earth is 20 minutes away</h2>
              <p className="max-w-[40ch] text-xl leading-snug text-muted-foreground">
                No doctor can watch live. Every check is logged with its photo and sent to Earth as a hand-off record.
              </p>
            </div>
            <div className="flex flex-col">
              <p className={cn(eyebrow, 'pb-3')}>Hand-off record</p>
              <dl className="flex flex-col">
                {RECORD.map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[9rem_1fr] gap-4 border-t border-border py-4 last:border-b">
                    <dt className="pt-0.5 text-sm font-semibold tracking-[0.14em] text-muted-foreground uppercase">{k}</dt>
                    <dd className="text-lg">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        {/* Closing */}
        <section data-scene="closing" className={cn('flex min-h-svh flex-col', gutter)}>
          <div className="flex max-w-[620px] flex-1 flex-col justify-center gap-8 py-24">
            <h2 className={cn(headline, 'text-[clamp(44px,5.4vw,84px)] leading-[0.96]')}>Ready when the link isn't</h2>
            <p className="max-w-[34ch] text-xl leading-snug text-muted-foreground">Walk through a tourniquet, one checked step at a time.</p>
            <DemoButton className="self-start" />
          </div>
          <footer className="flex flex-wrap items-end justify-between gap-4 py-8 text-sm text-muted-foreground">
            <span className="font-bold tracking-[0.18em] text-foreground uppercase">Flight Surgeon</span>
            <span>Training tool, not clinical decision support.</span>
          </footer>
        </section>
      </main>
    </>
  )
}
