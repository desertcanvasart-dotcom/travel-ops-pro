'use client'
// ============================================
// /order — the hosted order form, the customer's door into the intake
// ============================================
// The tour-up.jp inquiry form (お問合せフォーム), served by us: same fields,
// same meaning, but the answers arrive as structured data instead of an
// email, and /api/public/order-form runs the same pipeline the operator's
// paste page runs — client, programme, ONE draft quote. Japanese and
// operator-neutral by design: the visitor is the agency's traveller, not an
// Autoura prospect, and the operator's name lives in org settings, not here.
//
// Opened from the agency website's own buttons (2026-11-15), it is told
// which tour by the link — the same values the website's buttons always
// carried:
//   /order?id=<page id>&dt=<unix, JST midnight>   a programme on its date
//   /order?opt=<page id>                           an optional tour → the cart
// The tour's code, title and fares come from the website page
// (/api/public/website-page); the customer types none of it. Optional tours
// collect in a cart kept in this browser (the website's own cart was on
// T-UP), each line its own date and party; the customer goes back to the
// website's list to add another. The submit reads the page again on the
// server — nothing priced here is trusted.
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Loader2, CheckCircle2, Plus, Trash2, Plane } from 'lucide-react'
import { useFrameInfo } from '@/components/public/FrameContext'

const AIRPORTS = ['成田空港', '羽田空港', '関西空港', '中部国際空港', '福岡空港', 'その他・未定']
const PREFECTURES = [
  '北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県',
  '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県',
  '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県',
  '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県',
  '奈良県', '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県',
  '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県',
  '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県',
]
const MAX_COMPANIONS = 15

const MAX_CART = 10
const CART_KEY = 'order-optional-cart'

interface Companion { lastNameRomaji: string; firstNameRomaji: string; gender: string; birthDate: string }

/** What the website page says (GET /api/public/website-page). */
interface PageInfo {
  found: boolean
  pageId?: string
  code?: string
  title?: string | null
  withdrawn?: boolean
  fares?: Record<string, number>
  adultJpy?: number
  childJpy?: number
  childPercent?: number
  infantJpy?: number
  listUrl?: string | null
}

/** One optional tour in the cart. */
interface CartLine {
  pageId: string
  code: string
  title: string
  adultJpy?: number
  childJpy?: number
  date: string
  adults: number
  children: number
  infants: number
}

const yen = (n: number) => `¥${n.toLocaleString('ja-JP')}`

/** The calendar's dt (unix seconds, midnight in Japan) as YYYY-MM-DD. */
function jstDate(dt: string | null): string {
  if (!dt || !/^\d{9,11}$/.test(dt)) return ''
  return new Date((Number(dt) + 9 * 3600) * 1000).toISOString().slice(0, 10)
}

const pageIdOf = (v: string | null) => (v && /^\d{1,10}$/.test(v) ? v : null)

async function lookUp(kind: 'tour' | 'optional', id: string): Promise<PageInfo> {
  try {
    const r = await fetch(`/api/public/website-page?kind=${kind}&id=${id}`)
    return r.ok ? ((await r.json()) as PageInfo) : { found: false }
  } catch {
    return { found: false }
  }
}

// Browser storage can be missing or refuse (private window): the cart then
// lives only as long as the page.
function readCart(): CartLine[] {
  try {
    const raw = window.localStorage.getItem(CART_KEY)
    const v = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(v) ? (v as CartLine[]).filter(l => l && typeof l.pageId === 'string').slice(0, MAX_CART) : []
  } catch {
    return []
  }
}
function writeCart(lines: CartLine[]) {
  try {
    if (lines.length) window.localStorage.setItem(CART_KEY, JSON.stringify(lines))
    else window.localStorage.removeItem(CART_KEY)
  } catch { /* storage unavailable: the cart is this page's only */ }
}
const emptyCompanion = (): Companion => ({ lastNameRomaji: '', firstNameRomaji: '', gender: '', birthDate: '' })

// The website's own form look: square fields, grey label cells, the
// company's colours from the frame (SiteFrame sets --pp-* on the wrapper).
const field = 'w-full px-2.5 py-2 text-[15px] border border-[#bbb] rounded-sm bg-white outline-none focus:border-[var(--pp-nav)] focus:ring-1 focus:ring-[var(--pp-nav)]'
const labelCls = 'block text-xs text-gray-600 mb-1'
const Req = () => <span className="ml-1.5 inline-block px-1.5 py-px text-[11px] leading-4 font-semibold text-white bg-[#d9001b] rounded-sm align-middle">必須</span>

/** One table row: a grey label cell beside the fields, stacked on a phone. */
function Row({ label, req, children }: { label: string; req?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid md:grid-cols-[200px_1fr] border-b border-[#ccc] last:border-b-0">
      <div className="bg-[#efefef] px-4 py-2.5 md:py-3 text-sm font-semibold text-gray-800 md:border-r border-[#ccc] flex items-center flex-wrap">
        {label}{req && <Req />}
      </div>
      <div className="px-4 py-3 bg-white min-w-0">{children}</div>
    </div>
  )
}

/** A titled block: the heading in the company's colours, then a bordered table. */
function Block({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="flex items-end justify-between gap-3 pb-1.5 mb-3 border-b-2" style={{ borderColor: 'var(--pp-accent)' }}>
        <h2 className="text-lg font-bold" style={{ color: 'var(--pp-nav)' }}>{title}</h2>
        {action}
      </div>
      <div className="border border-[#ccc]">{children}</div>
    </section>
  )
}

const primaryBtn = 'inline-flex items-center justify-center gap-2 min-w-[260px] px-10 py-3.5 rounded-[10px] text-base font-bold shadow-sm hover:opacity-90 disabled:opacity-50 bg-[var(--pp-button)] text-[var(--pp-button-text)]'
const secondaryBtn = 'inline-flex items-center justify-center gap-2 min-w-[200px] px-8 py-3.5 rounded-[10px] text-base font-semibold border border-[#bbb] bg-[#e6e6e6] text-gray-800 hover:bg-[#dcdcdc]'

export default function PublicOrderPage() {
  // useSearchParams needs a Suspense boundary in the app router.
  return (
    <Suspense fallback={null}>
      <OrderForm />
    </Suspense>
  )
}

function OrderForm() {
  const params = useSearchParams()
  const frameInfo = useFrameInfo()
  const optPageId = pageIdOf(params.get('opt'))
  const tourPageId = pageIdOf(params.get('id'))
  const mode: 'tour' | 'optional' = optPageId || params.get('kind') === 'optional' ? 'optional' : 'tour'

  const [page, setPage] = useState<PageInfo | null>(null)
  const [loadingPage, setLoadingPage] = useState(Boolean(tourPageId || optPageId))
  const [cart, setCart] = useState<CartLine[]>([])
  const [listUrl, setListUrl] = useState<string | null>(null)

  const [f, setF] = useState({
    inquiryType: '申込み', tourCode: params.get('code')?.slice(0, 40) ?? '', tourTitle: '',
    departureDate1: jstDate(params.get('dt')) || (/^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : ''),
    departureDate2: '', departureAirport: '',
    adults: '2', children: '0', infants: '0',
    contactMethod: 'email', email: '', emailConfirm: '', phone: '',
    lastNameKanji: '', firstNameKanji: '', lastNameKana: '', firstNameKana: '',
    gender: '', birthDate: '',
    lastNameRomaji: '', firstNameRomaji: '',
    postalCode: '', prefecture: '', address: '',
    requests: '', website: '',
  })
  const [companions, setCompanions] = useState<Companion[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ reference: string | null } | null>(null)
  // 個人情報の取扱い — agreed before anything is sent, as on the website's
  // own form; then 入力内容の確認 shows what will be sent before it is.
  const [consent, setConsent] = useState(false)
  const [reviewing, setReviewing] = useState(false)

  // A programme: which tour the button was on.
  useEffect(() => {
    if (mode !== 'tour' || !tourPageId) return
    let live = true
    lookUp('tour', tourPageId).then(info => {
      if (!live) return
      setPage(info)
      if (info.found) setF(prev => ({ ...prev, tourCode: info.code ?? prev.tourCode, tourTitle: info.title ?? prev.tourTitle }))
      setLoadingPage(false)
    })
    return () => { live = false }
  }, [mode, tourPageId])

  // Optional tours: the cart, plus the one this button was on.
  useEffect(() => {
    if (mode !== 'optional') return
    let live = true
    const stored = readCart()
    setCart(stored)
    if (!optPageId) { setLoadingPage(false); return }
    lookUp('optional', optPageId).then(info => {
      if (!live) return
      if (info.listUrl) setListUrl(info.listUrl)
      setLoadingPage(false)
      if (!info.found || !info.code || info.withdrawn) { setPage(info); return }
      setCart(prev => {
        if (prev.some(l => l.pageId === optPageId) || prev.length >= MAX_CART) return prev
        const next = [...prev, {
          pageId: optPageId, code: info.code!, title: info.title ?? info.code!, adultJpy: info.adultJpy, childJpy: info.childJpy,
          date: '', adults: 2, children: 0, infants: 0,
        }]
        writeCart(next)
        return next
      })
    })
    return () => { live = false }
  }, [mode, optPageId])

  const setLine = (i: number, patch: Partial<CartLine>) => setCart(prev => {
    const next = prev.map((l, j) => (j === i ? { ...l, ...patch } : l))
    writeCart(next)
    return next
  })
  const removeLine = (i: number) => setCart(prev => {
    const next = prev.filter((_, j) => j !== i)
    writeCart(next)
    return next
  })

  const fareOn = (date: string) => (date && page?.fares ? page.fares[date] : undefined)
  const tourFromPage = mode === 'tour' && Boolean(page?.found)

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF(prev => ({ ...prev, [k]: e.target.value }))
  const setCompanion = (i: number, k: keyof Companion, v: string) =>
    setCompanions(prev => prev.map((c, j) => (j === i ? { ...c, [k]: v } : c)))

  const toTop = () => window.scrollTo({ top: 0, behavior: 'smooth' })

  // Step 1 — the form: checked here, then shown back for confirmation.
  const review = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (f.email.trim().toLowerCase() !== f.emailConfirm.trim().toLowerCase()) {
      setError('メールアドレスが確認用と一致しません。')
      toTop()
      return
    }
    if (mode === 'optional' && cart.length === 0) {
      setError('オプショナルツアーが選択されていません。')
      toTop()
      return
    }
    if (!consent) {
      setError('個人情報の取扱いについてご確認のうえ、「同意する」にチェックしてください。')
      toTop()
      return
    }
    setReviewing(true)
    toTop()
  }

  // Step 2 — sent only from the confirmation screen.
  const submit = async () => {
    setError(null)
    setBusy(true)
    try {
      const what = mode === 'optional'
        ? {
          kind: 'optional',
          items: cart.map(l => ({ pageId: l.pageId, tourCode: l.code, tourTitle: l.title, date: l.date, adults: l.adults, children: l.children, infants: l.infants })),
        }
        : {
          kind: 'tour',
          pageId: tourFromPage ? tourPageId : undefined,
          tourCode: f.tourCode,
          tourTitle: f.tourTitle,
          departureDate1: f.departureDate1,
          departureDate2: f.departureDate2 || undefined,
          departureAirport: f.departureAirport || undefined,
          adults: Number(f.adults),
          children: Number(f.children),
          infants: Number(f.infants),
        }
      const res = await fetch('/api/public/order-form', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...what,
          inquiryType: f.inquiryType,
          contactMethod: f.contactMethod,
          email: f.email,
          phone: f.phone || undefined,
          lastNameKanji: f.lastNameKanji || undefined,
          firstNameKanji: f.firstNameKanji || undefined,
          lastNameKana: f.lastNameKana || undefined,
          firstNameKana: f.firstNameKana || undefined,
          gender: f.gender || undefined,
          birthDate: f.birthDate || undefined,
          lastNameRomaji: f.lastNameRomaji,
          firstNameRomaji: f.firstNameRomaji,
          postalCode: f.postalCode || undefined,
          prefecture: f.prefecture || undefined,
          address: f.address || undefined,
          requests: f.requests || undefined,
          companions: companions
            .filter(c => c.lastNameRomaji.trim() || c.firstNameRomaji.trim())
            .map(c => ({ ...c, gender: c.gender || undefined, birthDate: c.birthDate || undefined })),
          website: f.website,
        }),
      })
      const j = await res.json()
      if (res.ok && j.success) {
        if (mode === 'optional') writeCart([])
        setDone({ reference: j.reference ?? null })
      }
      else {
        setError(j.error ?? '送信中にエラーが発生しました。時間をおいてお試しください。')
        setReviewing(false)
        toTop()
      }
    } catch {
      setError('送信中にエラーが発生しました。通信環境をご確認のうえ、時間をおいてお試しください。')
      toTop()
    } finally {
      setBusy(false)
    }
  }

  const title = mode === 'optional' ? 'オプショナルツアー申込み' : 'ツアー申込み・空席照会・お問い合わせ'
  // The title band as the website's own booking form draws it: a plane, the
  // title in spaced lettering, and a double rule underneath.
  const pageTitle = (
    <div className="text-center pt-6 md:pt-8 mb-6 md:mb-8 -mx-4 md:-mx-10">
      <h1 className="inline-flex items-center gap-2 md:gap-4 px-4 text-lg md:text-[30px] font-bold tracking-[0.12em] md:tracking-[0.2em] text-gray-800">
        <Plane className="w-7 h-7 md:w-12 md:h-12 shrink-0 fill-current text-gray-900" strokeWidth={1} aria-hidden="true" />{title}
      </h1>
      <div className="mt-5 md:mt-7 h-[5px] border-y" style={{ borderColor: 'var(--pp-nav)' }} />
    </div>
  )

  if (done) {
    return (
      <div className="px-4 md:px-10 pb-14">
        {pageTitle}
        <div className="max-w-2xl mx-auto border border-[#ccc] p-8 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 mx-auto" style={{ color: 'var(--pp-nav)' }} />
          <h2 className="text-xl font-bold" style={{ color: 'var(--pp-nav)' }}>{f.inquiryType === 'お問合せ' ? 'お問合せを承りました' : 'お申込みを承りました'}</h2>
          {done.reference && (
            <p className="text-sm text-gray-700">
              受付番号：<span className="font-mono font-semibold text-gray-900">{done.reference}</span>
            </p>
          )}
          <p className="text-sm text-gray-700 leading-relaxed">
            内容を確認のうえ、担当者よりご連絡いたします。
            <br />
            確認のご連絡が届かない場合は、恐れ入りますがお電話またはメールにてお問合せください。
          </p>
          {frameInfo.phone && <p className="text-sm text-gray-700">お電話：<a href={`tel:${frameInfo.phone.replace(/[^\d+]/g, '')}`} className="font-semibold underline">{frameInfo.phone}</a></p>}
        </div>
      </div>
    )
  }

  // What the customer is about to send, in the order they entered it.
  const genderJa = (g: string) => (g === 'male' ? '男' : g === 'female' ? '女' : '')
  const fare1 = mode === 'tour' ? fareOn(f.departureDate1) : undefined
  const estimate = (() => {
    if (mode === 'optional') {
      let sum = 0
      for (const l of cart) {
        if ((l.adults > 0 && !l.adultJpy) || (l.children > 0 && !l.childJpy)) return null
        sum += l.adults * (l.adultJpy ?? 0) + l.children * (l.childJpy ?? 0)
      }
      return sum > 0 ? sum : null
    }
    if (!fare1) return null
    const children = Number(f.children), infants = Number(f.infants)
    if (children > 0 && !page?.childPercent) return null
    if (infants > 0 && typeof page?.infantJpy !== 'number') return null
    return Number(f.adults) * fare1 + children * Math.round((fare1 * (page?.childPercent ?? 0)) / 100) + infants * (page?.infantJpy ?? 0)
  })()
  const party = (a: number | string, c: number | string, i: number | string) =>
    [`大人 ${a}名`, Number(c) ? `子供 ${c}名` : '', Number(i) ? `幼児 ${i}名` : ''].filter(Boolean).join('、')
  const reviewRows: Array<[string, React.ReactNode]> = [
    ...(mode === 'tour'
      ? ([
        ['問合せ種別', f.inquiryType],
        ['ツアー', <>{f.tourTitle || '—'}<br /><span className="text-xs text-gray-500">ツアーコード：{f.tourCode}</span></>],
        ['出発日（第1希望）', f.departureDate1],
        ...(f.departureDate2 ? [['出発日（第2希望）', f.departureDate2]] : []),
        ...(f.departureAirport ? [['出発地', f.departureAirport]] : []),
        ['参加人数', party(f.adults, f.children, f.infants)],
      ] as Array<[string, React.ReactNode]>)
      : cart.map((l, i) => [`オプショナルツアー${cart.length > 1 ? i + 1 : ''}`, <>{l.title}<br /><span className="text-xs text-gray-500">{l.code}　利用日：{l.date}　{party(l.adults, l.children, l.infants)}</span></>] as [string, React.ReactNode])),
    ...(estimate ? [['旅行代金（目安）', <><span className="font-bold text-[#e60000]">{yen(estimate)}</span><span className="block text-xs text-gray-500 mt-1">ウェブサイト掲載の料金による目安です。確定金額は担当者よりご案内いたします。</span></>] as [string, React.ReactNode]] : []),
    ['お名前（漢字）', `${f.lastNameKanji} ${f.firstNameKanji}`.trim() || '—'],
    ['お名前（カナ）', `${f.lastNameKana} ${f.firstNameKana}`.trim() || '—'],
    ['お名前（ローマ字）', `${f.lastNameRomaji} ${f.firstNameRomaji}`],
    ['性別・生年月日', [genderJa(f.gender), f.birthDate].filter(Boolean).join('　') || '—'],
    ['メールアドレス', f.email],
    ['電話番号', f.phone || '—'],
    ['希望連絡方法', f.contactMethod === 'phone' ? '電話' : 'メール'],
    ['ご住所', [f.postalCode && `〒${f.postalCode}`, f.prefecture, f.address].filter(Boolean).join(' ') || '—'],
    ...companions
      .filter(c => c.lastNameRomaji.trim() || c.firstNameRomaji.trim())
      .map((c, i) => [`同行者${i + 1}`, [`${c.lastNameRomaji} ${c.firstNameRomaji}`, genderJa(c.gender), c.birthDate].filter(Boolean).join('　')] as [string, React.ReactNode]),
    ['ご要望・ご質問', f.requests ? <span className="whitespace-pre-wrap">{f.requests}</span> : '—'],
  ]

  if (reviewing) {
    return (
      <div className="px-4 md:px-10 pb-14">
        {pageTitle}
        <div className="max-w-3xl mx-auto space-y-6">
          <p className="text-center text-sm text-gray-700">以下の内容でよろしければ「この内容で送信する」を押してください。</p>
          {error && <div className="border border-red-300 bg-red-50 text-red-800 p-4 text-sm">{error}</div>}
          <Block title="入力内容の確認">
            {reviewRows.map(([label, value], i) => (
              <Row key={i} label={label}><div className="text-[15px] text-gray-900 break-words">{value}</div></Row>
            ))}
          </Block>
          <div className="flex flex-col-reverse sm:flex-row items-center justify-center gap-3 pt-2">
            <button type="button" onClick={() => { setReviewing(false); toTop() }} disabled={busy} className={secondaryBtn}>修正する</button>
            <button type="button" onClick={submit} disabled={busy} className={primaryBtn}>
              {busy && <Loader2 className="w-5 h-5 animate-spin" />}この内容で送信する
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="px-4 md:px-10 pb-14">
      {pageTitle}
      <form onSubmit={review} className="max-w-3xl mx-auto space-y-8">
        <p className="text-sm text-gray-700 text-center">
          {mode === 'optional' ? 'ご利用日と参加人数をご入力ください。' : tourFromPage ? 'ご希望の出発日と内容をご入力ください。' : 'ご希望のツアーコードと内容をご入力ください。'}
          <Req /> は必ずご入力ください。
        </p>

        {error && <div className="border border-red-300 bg-red-50 text-red-800 p-4 text-sm">{error}</div>}

        {/* Honeypot — off-screen, never filled by a person. */}
        <div aria-hidden="true" className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden">
          <label>
            ウェブサイト
            <input type="text" tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} />
          </label>
        </div>

        {/* 個人情報の取扱い — first, as on the company's own website form: the
            policy in full (Settings → Company → Public order page look), then
            同意する. Without a policy text, a short sentence and the link. */}
        <Block title="個人情報の取扱いについて">
          <div className="p-4 space-y-3 text-sm text-gray-800 leading-relaxed">
            {frameInfo.privacyText ? (
              <div
                role="region"
                aria-label="個人情報の取扱いについて"
                tabIndex={0}
                className="max-h-[300px] overflow-y-auto border border-[#ccc] bg-white px-3 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap break-words focus:outline-none focus:ring-1 focus:ring-[var(--pp-nav)]"
                data-testid="privacy-text"
              >
                <Linked text={frameInfo.privacyText} />
              </div>
            ) : (
              <p>
                お客様からいただいた個人情報は、航空券・ホテル・ツアーなどのご予約・手配およびご連絡のために使用し、
                業務上必要な範囲内において運送・宿泊機関等および手配代行者に提供いたします。
              </p>
            )}
            {frameInfo.privacyUrl && (
              <p className="text-xs">
                <a href={frameInfo.privacyUrl} target="_blank" rel="noopener noreferrer" className="underline font-semibold" style={{ color: 'var(--pp-nav)' }}>個人情報の取扱いについて（ウェブサイト）</a>
              </p>
            )}
            <label className="flex items-center justify-center gap-2 py-2 bg-[#efefef] border border-[#ccc] text-[15px] font-semibold cursor-pointer">
              <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="w-5 h-5 accent-[var(--pp-nav)]" />
              同意する<Req />
            </label>
          </div>
        </Block>

        {mode === 'optional' && (
          <Block title="お申込みのオプショナルツアー">
            <div className="p-4 space-y-4">
              {loadingPage && (
                <p className="text-sm text-gray-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />ツアー情報を読み込んでいます…</p>
              )}
              {page && !page.found && (
                <p className="text-sm text-red-700">ツアー情報を読み込めませんでした。恐れ入りますが、ツアーのページからもう一度お進みください。</p>
              )}
              {page?.withdrawn && <p className="text-sm text-red-700">このツアーの掲載は終了しております。</p>}
              {!loadingPage && cart.length === 0 && <p className="text-sm text-gray-500">選択されたオプショナルツアーはありません。</p>}
              {cart.map((l, i) => {
                const subtotal = (l.adults > 0 && !l.adultJpy) || (l.children > 0 && !l.childJpy)
                  ? null : l.adults * (l.adultJpy ?? 0) + l.children * (l.childJpy ?? 0)
                return (
                  <div key={l.pageId} className="border border-[#ccc]">
                    <div className="flex items-start justify-between gap-3 bg-[#efefef] px-4 py-2.5 border-b border-[#ccc]">
                      <div>
                        <p className="text-[15px] font-semibold" style={{ color: 'var(--pp-nav)' }}>{l.title}</p>
                        <p className="text-xs text-gray-600 mt-0.5">ツアーコード：{l.code}
                          {(l.adultJpy || l.childJpy) ? `　${l.adultJpy ? `大人 ${yen(l.adultJpy)}` : ''}${l.childJpy ? `　子供 ${yen(l.childJpy)}` : ''}（お一人様）` : ''}
                        </p>
                      </div>
                      <button type="button" onClick={() => removeLine(i)} className="text-gray-500 hover:text-red-600 shrink-0 p-1" aria-label={`${l.title}を削除`}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4">
                      <div className="col-span-2 sm:col-span-1">
                        <label className={labelCls}>利用日<Req /></label>
                        <input type="date" required value={l.date} onChange={e => setLine(i, { date: e.target.value })} className={field} />
                      </div>
                      {([
                        ['adults', '大人（12歳以上）'],
                        ['children', '子供（2〜11歳）'],
                        ['infants', '幼児（2歳未満）'],
                      ] as const).map(([key, label]) => (
                        <div key={key}>
                          <label className={labelCls}>{label}</label>
                          <select value={l[key]} onChange={e => setLine(i, { [key]: Number(e.target.value) })} className={field}>
                            {Array.from({ length: 16 }, (_, n) => n).map(n => <option key={n} value={n}>{n}人</option>)}
                          </select>
                        </div>
                      ))}
                    </div>
                    {subtotal !== null && subtotal > 0 && (
                      <p className="text-sm text-gray-800 text-right px-4 pb-3">小計（目安）：<span className="font-bold text-[#e60000]">{yen(subtotal)}</span></p>
                    )}
                  </div>
                )
              })}
              {listUrl && cart.length < MAX_CART && (
                <a href={listUrl} className="inline-flex items-center gap-1 text-sm font-semibold underline" style={{ color: 'var(--pp-nav)' }}>
                  <Plus className="w-4 h-4" />他のオプショナルツアーを追加する
                </a>
              )}
              <p className="text-xs text-gray-500">料金は目安です。ピーク期の追加料金などは、担当者よりご案内いたします。</p>
            </div>
          </Block>
        )}

        {mode === 'tour' && (
          <Block title="お問合せフォーム">
            <Row label="問合せ種別" req>
              <div className="flex gap-6">
                {['申込み', 'お問合せ'].map(v => (
                  <label key={v} className="flex items-center gap-2 text-[15px]">
                    <input type="radio" name="inquiryType" value={v} checked={f.inquiryType === v} onChange={set('inquiryType')} className="w-4 h-4 accent-[var(--pp-nav)]" />
                    {v}
                  </label>
                ))}
              </div>
            </Row>
            {loadingPage && (
              <Row label="ツアー">
                <p className="text-sm text-gray-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />ツアー情報を読み込んでいます…</p>
              </Row>
            )}
            {tourFromPage ? (<>
              <Row label="ツアーコード"><p className="text-[15px]">{f.tourCode}</p></Row>
              <Row label="ツアータイトル">
                <p className="text-[15px] font-semibold leading-relaxed" style={{ color: 'var(--pp-nav)' }}>{f.tourTitle}</p>
                {page?.withdrawn && <p className="text-sm text-red-700 mt-2">このツアーの掲載は終了しております。お申込みはお問合せとして承ります。</p>}
              </Row>
            </>) : !loadingPage && (<>
              <Row label="ツアーコード" req>
                <input type="text" required value={f.tourCode} onChange={set('tourCode')} placeholder="例: NEK803-ABCR" className={`${field} font-mono max-w-xs`} maxLength={40} />
              </Row>
              <Row label="ツアータイトル">
                <input type="text" value={f.tourTitle} onChange={set('tourTitle')} placeholder="例: ナイル川クルーズの旅 8日間" className={field} maxLength={200} />
              </Row>
            </>)}
            <Row label="希望出発日" req>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>出発日（第1希望）<Req /></label>
                  <input type="date" required value={f.departureDate1} onChange={set('departureDate1')} className={field} />
                  <FareHint fare={fareOn(f.departureDate1)} date={f.departureDate1} hasFares={Boolean(page?.fares && Object.keys(page.fares).length)} childPercent={page?.childPercent} infantJpy={page?.infantJpy} />
                </div>
                <div>
                  <label className={labelCls}>出発日（第2希望）※ある場合のみ</label>
                  <input type="date" value={f.departureDate2} onChange={set('departureDate2')} className={field} />
                  {f.departureDate2 && <FareHint fare={fareOn(f.departureDate2)} date={f.departureDate2} hasFares={Boolean(page?.fares && Object.keys(page.fares).length)} childPercent={page?.childPercent} infantJpy={page?.infantJpy} />}
                </div>
              </div>
            </Row>
            <Row label="出発地">
              <select value={f.departureAirport} onChange={set('departureAirport')} className={`${field} max-w-xs`}>
                <option value="">選択してください</option>
                {AIRPORTS.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </Row>
            <Row label="参加人数" req>
              <div className="grid grid-cols-3 gap-3 max-w-lg">
                {([
                  ['adults', '大人（12歳以上）', 1],
                  ['children', '子供（2〜11歳）', 0],
                  ['infants', '幼児（2歳未満）', 0],
                ] as const).map(([key, label, min]) => (
                  <div key={key}>
                    <label className={labelCls}>{label}</label>
                    <select value={f[key]} onChange={set(key)} className={field}>
                      {Array.from({ length: 16 - min }, (_, i) => i + min).map(n => <option key={n} value={n}>{n}人</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </Row>
          </Block>
        )}

        <Block title="代表者さまの情報">
          <Row label="お名前（漢字）">
            <div className="flex gap-2 max-w-md">
              <input type="text" value={f.lastNameKanji} onChange={set('lastNameKanji')} placeholder="姓（例: 山田）" className={field} maxLength={60} aria-label="姓（漢字）" />
              <input type="text" value={f.firstNameKanji} onChange={set('firstNameKanji')} placeholder="名（例: 太郎）" className={field} maxLength={60} aria-label="名（漢字）" />
            </div>
          </Row>
          <Row label="お名前（カナ）">
            <div className="flex gap-2 max-w-md">
              <input type="text" value={f.lastNameKana} onChange={set('lastNameKana')} placeholder="セイ（例: ヤマダ）" className={field} maxLength={60} aria-label="セイ" />
              <input type="text" value={f.firstNameKana} onChange={set('firstNameKana')} placeholder="メイ（例: タロウ）" className={field} maxLength={60} aria-label="メイ" />
            </div>
          </Row>
          <Row label="お名前（ローマ字）" req>
            <div className="flex gap-2 max-w-md">
              <input type="text" required value={f.lastNameRomaji} onChange={e => setF(p => ({ ...p, lastNameRomaji: e.target.value.toUpperCase() }))} placeholder="姓（例: YAMADA）" className={field} maxLength={60} aria-label="姓（ローマ字）" />
              <input type="text" required value={f.firstNameRomaji} onChange={e => setF(p => ({ ...p, firstNameRomaji: e.target.value.toUpperCase() }))} placeholder="名（例: TARO）" className={field} maxLength={60} aria-label="名（ローマ字）" />
            </div>
            <p className="text-xs text-gray-600 mt-1.5">パスポート記載のローマ字でご記入ください。</p>
          </Row>
          <Row label="性別">
            <div className="flex gap-6">
              {([['male', '男'], ['female', '女']] as const).map(([v, label]) => (
                <label key={v} className="flex items-center gap-2 text-[15px]">
                  <input type="radio" name="gender" value={v} checked={f.gender === v} onChange={set('gender')} className="w-4 h-4 accent-[var(--pp-nav)]" />
                  {label}
                </label>
              ))}
            </div>
          </Row>
          <Row label="生年月日">
            <input type="date" value={f.birthDate} onChange={set('birthDate')} className={`${field} max-w-[220px]`} aria-label="生年月日" />
          </Row>
        </Block>

        <Block title="ご連絡先">
          <Row label="希望連絡方法" req>
            <div className="flex gap-6">
              {([['email', 'メール'], ['phone', '電話']] as const).map(([v, label]) => (
                <label key={v} className="flex items-center gap-2 text-[15px]">
                  <input type="radio" name="contactMethod" value={v} checked={f.contactMethod === v} onChange={set('contactMethod')} className="w-4 h-4 accent-[var(--pp-nav)]" />
                  {label}
                </label>
              ))}
            </div>
          </Row>
          <Row label="メールアドレス" req>
            <input type="email" required value={f.email} onChange={set('email')} placeholder="例: taro@example.jp" className={`${field} max-w-md`} maxLength={120} aria-label="メールアドレス" />
            <p className="text-xs text-gray-600 mt-1.5">パソコンのメールアドレスをおすすめします。携帯電話のメールをご利用の場合は、受信設定をご確認ください。</p>
          </Row>
          <Row label="メールアドレス（確認）" req>
            <input type="email" required value={f.emailConfirm} onChange={set('emailConfirm')} placeholder="確認のため、もう一度ご入力ください" className={`${field} max-w-md`} maxLength={120} aria-label="メールアドレス（確認）" />
          </Row>
          <Row label="電話番号">
            <input type="tel" value={f.phone} onChange={set('phone')} placeholder="例: 03-1111-2222" className={`${field} max-w-xs`} maxLength={40} aria-label="電話番号" />
          </Row>
          <Row label="ご住所">
            <div className="space-y-2 max-w-md">
              <div className="flex gap-2">
                <input type="text" value={f.postalCode} onChange={set('postalCode')} placeholder="〒 例: 100-1234" className={`${field} max-w-[160px]`} maxLength={10} aria-label="郵便番号" />
                <select value={f.prefecture} onChange={set('prefecture')} className={`${field} max-w-[180px]`} aria-label="都道府県">
                  <option value="">都道府県</option>
                  {PREFECTURES.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <input type="text" value={f.address} onChange={set('address')} placeholder="市区町村・番地・建物名" className={field} maxLength={300} aria-label="市区町村・番地" />
            </div>
          </Row>
        </Block>

        <Block
          title="同行者さま"
          action={companions.length < MAX_COMPANIONS && (
            <button type="button" onClick={() => setCompanions(prev => [...prev, emptyCompanion()])} className="inline-flex items-center gap-1 text-sm font-semibold underline" style={{ color: 'var(--pp-nav)' }}>
              <Plus className="w-4 h-4" />同行者を追加
            </button>
          )}
        >
          {companions.length === 0 && <p className="px-4 py-3 text-sm text-gray-600">同行者さまがいらっしゃる場合は「同行者を追加」を押してご入力ください（最大{MAX_COMPANIONS}名）。</p>}
          {companions.map((c, i) => (
            <Row key={i} label={`同行者${i + 1}`}>
              <div className="space-y-2">
                <div className="flex gap-2 max-w-md">
                  <input type="text" required value={c.lastNameRomaji} onChange={e => setCompanion(i, 'lastNameRomaji', e.target.value.toUpperCase())} placeholder="姓（ローマ字）" className={field} maxLength={60} aria-label={`同行者${i + 1}の姓`} />
                  <input type="text" required value={c.firstNameRomaji} onChange={e => setCompanion(i, 'firstNameRomaji', e.target.value.toUpperCase())} placeholder="名（ローマ字）" className={field} maxLength={60} aria-label={`同行者${i + 1}の名`} />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select value={c.gender} onChange={e => setCompanion(i, 'gender', e.target.value)} className={`${field} max-w-[110px]`} aria-label={`同行者${i + 1}の性別`}>
                    <option value="">性別</option>
                    <option value="male">男</option>
                    <option value="female">女</option>
                  </select>
                  <input type="date" value={c.birthDate} onChange={e => setCompanion(i, 'birthDate', e.target.value)} className={`${field} max-w-[200px]`} aria-label={`同行者${i + 1}の生年月日`} />
                  <button type="button" onClick={() => setCompanions(prev => prev.filter((_, j) => j !== i))} className="ml-auto text-sm text-gray-600 hover:text-red-600 inline-flex items-center gap-1" aria-label={`同行者${i + 1}を削除`}>
                    <Trash2 className="w-4 h-4" />削除
                  </button>
                </div>
              </div>
            </Row>
          ))}
        </Block>

        <Block title="ご要望・ご質問など">
          <div className="p-4">
            <textarea value={f.requests} onChange={set('requests')} rows={5} maxLength={4000} placeholder="お部屋のご希望、食事制限、延泊のご相談など、ご自由にご記入ください。" className={field} aria-label="ご要望・ご質問など" />
          </div>
        </Block>


        <div className="text-center pt-2">
          <button type="submit" disabled={busy} className={primaryBtn}>入力内容の確認</button>
        </div>
      </form>
    </div>
  )
}

/** The website's fare for the chosen date, or a note that it has none. */
function FareHint({ fare, date, hasFares, childPercent, infantJpy }: { fare?: number; date: string; hasFares: boolean; childPercent?: number; infantJpy?: number }) {
  if (!date || !hasFares) return null
  if (fare) {
    return (
      <p className="text-xs text-gray-700 mt-1.5">
        旅行代金：大人 <span className="font-bold text-[#e60000]">{yen(fare)}</span>（2名1室利用時お一人様）
        {childPercent ? `、子供 ${yen(Math.round((fare * childPercent) / 100))}` : ''}
        {typeof infantJpy === 'number' ? `、幼児 ${yen(infantJpy)}` : ''}
      </p>
    )
  }
  return <p className="text-xs text-amber-700 mt-1">この日は出発設定がありません。ご希望の場合はご要望欄にご記入ください。</p>
}

/** Text with its email addresses and web links made clickable ("mailto:" in
 *  the text is shown as the bare address). Everything else stays text. */
function Linked({ text }: { text: string }) {
  const parts = text.split(/((?:mailto:)?[\w.+-]+@[\w-]+(?:\.[\w-]+)+|https?:\/\/[^\s　）)]+)/g)
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0) return part
        const email = part.replace(/^mailto:/, '')
        const href = part.startsWith('http') ? part : `mailto:${email}`
        return (
          <a key={i} href={href} className="underline" style={{ color: 'var(--pp-nav)' }} {...(part.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            {part.startsWith('http') ? part : email}
          </a>
        )
      })}
    </>
  )
}
