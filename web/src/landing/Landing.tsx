// The SpaceRouter landing page: a short scroll story in chapters, leading into the demo at /demo.
// Each chapter is a full-bleed band in its own tone. The visual on the right changes with the
// story (Mars, the ship, the ship-to-Earth link, the routing view); Mars turns as you scroll.
// Colors, radius and font come from the app's theme tokens (web/src/index.css).
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowRight, Camera01, CheckCircle, ChevronDown, MessageChatSquare, PlayCircle } from '@untitledui/icons'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { EarthLink } from './EarthLink'
import { RoutingDiagram, type LinkState } from './Routing'

const Scene = lazy(() => import('./Scene'))

const DEMO = '/demo'

const CARDS: { icon: typeof Camera01; title: ReactNode; text: string }[] = [
  { icon: MessageChatSquare, title: 'Describe the injury', text: 'Say or type what happened. SpaceRouter gives the steps, one at a time.' },
  { icon: Camera01, title: 'Checked from the camera', text: 'Each step is checked against the protocol from a photo of your hands.' },
  {
    icon: CheckCircle,
    title: (
      <>
        <span className="text-pass">Pass</span> or <span className="text-fix">fix</span>
      </>
    ),
    text: 'Pass moves you on. Fix says exactly what to change.',
  },
  { icon: AlertTriangle, title: 'Stuck? Get help', text: 'If a step fails twice, SpaceRouter tells you to stop and get help.' },
]

const STATES: { id: LinkState; name: string; text: string }[] = [
  { id: 'connected', name: 'Cloud up', text: 'Each check runs on the cloud model and comes back in about a second.' },
  { id: 'degraded', name: 'No reply', text: 'The cloud stops answering. The same check reruns on the laptop.' },
  { id: 'offline', name: 'No network', text: 'Mars mode. The model on the laptop checks every step.' },
]

// Size classes go after this, each with its own leading (tailwind-merge drops a leading set before a size).
const headline = 'font-bold uppercase tracking-[0.02em]'
const eyebrow = 'text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground'
const gutter = 'px-6 md:px-[6vw]'
// Section content sits above the 3D layer (z-1), which sits above the section bands.
const above = 'relative z-[2]'

function DemoButton({ className }: { className?: string }) {
  return (
    <Button
      asChild
      className={cn(
        'h-14 gap-2.5 rounded-full bg-foreground px-8 text-base font-semibold text-background hover:bg-foreground/85 focus-visible:ring-foreground/60 [&_svg:not([class*=size-])]:size-5',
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

// One idea per card. They rise into place as the section scrolls in.
function Flashcards() {
  const ref = useRef<HTMLUListElement>(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setShown(true), { threshold: 0.25 })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <ul ref={ref} className="grid gap-4 sm:grid-cols-2">
      {CARDS.map((c, i) => (
        <li
          key={i}
          className={cn(
            'flex flex-col gap-3 rounded-xl border border-border bg-background p-6 transition-[opacity,translate] duration-700 ease-[var(--ease-out-strong)]',
            shown ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0',
          )}
          style={{ transitionDelay: shown ? `${i * 110}ms` : '0ms' }}
        >
          <c.icon className="size-6 text-foreground" />
          <h3 className="text-xl font-bold">{c.title}</h3>
          <p className="text-base leading-snug text-muted-foreground">{c.text}</p>
        </li>
      ))}
    </ul>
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
      const max = document.documentElement.scrollHeight - window.innerHeight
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
            'relative flex h-full items-center justify-center gap-2 text-base font-semibold text-background transition-opacity duration-300',
            done ? 'opacity-100 delay-200' : 'opacity-0',
          )}
        >
          View demo
          <ArrowRight className="size-5" />
        </span>
      </a>

      <Suspense fallback={null}>
        <Scene />
      </Suspense>

      <main>
        {/* 1. Hero: Mars */}
        <section data-scene="hero" className={cn('flex min-h-svh flex-col bg-background', gutter)}>
          <nav className={cn(above, 'flex items-center justify-between pt-8 pb-4')}>
            <span className="text-base font-bold tracking-[0.18em] uppercase">SpaceRouter</span>
            <div className="hidden items-center gap-8 md:flex">
              {[
                ['How it works', '#how'],
                ['Earth link', '#earth'],
                ['Routing', '#routing'],
              ].map(([name, href]) => (
                <a key={href} href={href} className="text-sm font-semibold tracking-[0.14em] text-muted-foreground uppercase transition-colors hover:text-foreground">
                  {name}
                </a>
              ))}
            </div>
          </nav>
          <div className={cn(above, 'flex max-w-[640px] flex-1 flex-col justify-center gap-8 py-16 max-md:justify-end')}>
            <p className={eyebrow}>Hands-on care coach for Mars</p>
            <h1 className={cn(headline, 'text-[clamp(48px,6.6vw,108px)] leading-[0.95]')}>SpaceRouter</h1>
            <p className="max-w-[30ch] text-[clamp(20px,1.7vw,26px)] leading-snug">Walks a crew member through treating an injury and checks every step from the camera.</p>
            <DemoButton className="self-start" />
          </div>
          <a
            href="#how"
            className={cn(above, 'flex items-center gap-2 self-start pb-10 text-sm font-semibold tracking-[0.14em] text-muted-foreground uppercase hover:text-foreground')}
          >
            Scroll
            <ChevronDown className="size-4" />
          </a>
        </section>

        {/* 2. How it works: the ship */}
        <section id="how" data-scene="how" className={cn('flex min-h-svh items-center bg-background py-24 max-md:items-end max-md:pt-[60svh]', gutter)}>
          <div className={cn(above, 'flex w-full max-w-[640px] flex-col gap-10')}>
            <div className="flex flex-col gap-5">
              <p className={eyebrow}>How it works</p>
              <h2 className={cn(headline, 'text-[clamp(40px,4.6vw,68px)] leading-[1.02]')}>Every step, checked</h2>
            </div>
            <Flashcards />
          </div>
        </section>

        {/* 3. Earth link: ship to Earth, pinned while the hand-off records travel */}
        <section id="earth" data-scene="earth" className="h-[220vh] bg-background">
          <div className={cn(above, 'sticky top-0 flex h-svh flex-col justify-center overflow-hidden max-md:justify-end max-md:pb-16', gutter)}>
            <EarthLink />
            <div className="relative flex max-w-[460px] flex-col gap-5">
              <p className={eyebrow}>Earth link</p>
              <h2 className={cn(headline, 'text-[clamp(40px,4.6vw,68px)] leading-[1.02]')}>Earth follows every step</h2>
              <p className="max-w-[36ch] text-xl leading-snug text-muted-foreground">
                Every check and its photo streams home as it happens. Mission control sees it as soon as physics allows and sends feedback. The crew is never on their own.
              </p>
            </div>
          </div>
        </section>

        {/* 4. Routing: pinned while the link goes from connected to degraded to offline */}
        <section id="routing" ref={routingRef} data-scene="routing" className="h-[300vh] bg-background">
          <div
            className={cn(
              above,
              'sticky top-0 grid h-svh content-center items-center gap-6 overflow-hidden py-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-12',
              gutter,
            )}
          >
            <div className="flex flex-col gap-5">
              <p className={cn(eyebrow, 'max-md:hidden')}>Routing</p>
              <h2 className={cn(headline, 'max-w-[14ch] text-[clamp(32px,3.6vw,54px)] leading-[1.02]')}>Cloud when it can. Laptop when it can't.</h2>
              <ol className="flex gap-6 md:gap-8" aria-label="Link state">
                {STATES.map((s, i) => (
                  <li
                    key={s.id}
                    aria-current={i === link ? 'step' : undefined}
                    className={cn(
                      'flex flex-col gap-2 border-t-2 pt-3 text-sm font-semibold tracking-[0.14em] uppercase transition-colors duration-500',
                      i === link ? 'border-foreground text-foreground' : 'border-border text-muted-foreground',
                    )}
                  >
                    {s.name}
                  </li>
                ))}
              </ol>
              <p className="min-h-[2.8em] max-w-[34ch] text-lg leading-snug md:text-xl" aria-live="polite">
                {state.text}
              </p>
              <p className="text-sm font-semibold tracking-[0.14em] text-muted-foreground uppercase max-md:hidden">Either way, every check still goes to Earth</p>
            </div>
            <RoutingDiagram state={state.id} />
          </div>
        </section>

        {/* 5. Footage: a 16:9 slot for real product footage, to be chosen later */}
        <section id="footage" data-scene="footage" className={cn('flex min-h-svh flex-col justify-center gap-10 bg-background py-24', gutter)}>
          <div className={cn(above, 'flex flex-col gap-5')}>
            <p className={eyebrow}>In action</p>
            <h2 className={cn(headline, 'text-[clamp(40px,4.6vw,68px)] leading-[1.02]')}>See it run</h2>
          </div>
          {/* FOOTAGE SLOT: replace this frame's contents with the clip (16:9 <video>, bundled, no CDN). */}
          <div
            data-slot="footage"
            className={cn(above, 'flex aspect-video w-full max-w-[min(1100px,calc((100svh-280px)*16/9))] flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-faint text-muted-foreground')}
          >
            <PlayCircle className="size-12" />
            <span className="text-lg">Product footage coming soon</span>
          </div>
        </section>

        {/* 6. Closing */}
        <section data-scene="closing" className={cn('flex min-h-svh flex-col bg-background', gutter)}>
          <div className={cn(above, 'flex max-w-[640px] flex-1 flex-col justify-center gap-8 py-24')}>
            <h2 className={cn(headline, 'text-[clamp(44px,5.4vw,84px)] leading-[0.96]')}>Coached on Mars. Followed from Earth.</h2>
            <p className="max-w-[34ch] text-xl leading-snug text-muted-foreground">Try it on an injury, one checked step at a time.</p>
            <DemoButton className="self-start" />
          </div>
          <footer className={cn(above, 'flex flex-wrap items-end justify-between gap-4 py-8 text-sm text-muted-foreground')}>
            <span className="font-bold tracking-[0.18em] text-foreground uppercase">SpaceRouter</span>
            <span>Training tool, not clinical decision support.</span>
          </footer>
        </section>
      </main>
    </>
  )
}
