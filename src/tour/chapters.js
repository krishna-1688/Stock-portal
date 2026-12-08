// The guided demo, told the same way as the video: staff count the shelf, the owner orders on WhatsApp.
//
// Each step points at one element (found by its data-tour marker) and waits for the visitor to do the
// real thing:
//   wait.type 'route'  — the step is done when the page changes to wait.test
//   wait.type 'click'  — done when the highlighted element is tapped
//   wait.type 'change' — done when wait.read() changes and then stays the same for wait.debounce ms
//   wait.type 'event'  — done when one of wait.names is dispatched on window (wait.back goes one step back)
//   wait.type 'next'   — an information step with a Next button
// `at` is the page the step lives on and `go` is how to get back there. `text`/`title` may be functions of
// (ctx, element). `capture(element)` saves details (like the chosen agency) into ctx when it is tapped.

const qtyTotal = () => document.querySelector('[data-tour="submit-stock"]')?.dataset.total
const orderTotal = () => document.querySelector('[data-tour="send-order"]')?.dataset.qty
const agencyOf = el => ({ agencyId: el.dataset.tourId, agencyName: el.dataset.tourName })
// The words on a button (e.g. 'Resubmit Stock' when this agency was already counted today).
const buttonLabel = (el, fallback) => (el?.querySelector('span') ?? el)?.textContent?.trim() || fallback

const STAFF_HOME = /^\/staff\/agencies\/?$/
const STAFF_ENTRY = /^\/staff\/agencies\/[^/]+$/
const OWNER_LIST = /^\/admin\/agencies\/?$/
const OWNER_AGENCY = /^\/admin\/agencies\/[^/]+$/

export const CHAPTERS = {
  staff: {
    id: 'staff',
    label: 'Staff',
    user: 'demo_staff',
    start: '/staff/agencies',
    intro: {
      kicker: 'Part 1 of 2',
      title: 'Your staff count the stock',
      text: "You're now holding your staff's phone. Let's count one agency's stock together. It takes about 30 seconds.",
      button: 'Start',
    },
    steps: [
      {
        id: 'pick', at: STAFF_HOME, go: () => '/staff/agencies',
        target: '[data-tour="agency"]', capture: agencyOf,
        title: (ctx, el) => `Tap ${el?.dataset.tourName ?? 'an agency'}`,
        text: 'Every company that supplies your shop is listed here. Staff open the one that came today.',
        wait: { type: 'route', test: STAFF_ENTRY },
      },
      {
        id: 'count', at: STAFF_ENTRY, go: ctx => `/staff/agencies/${ctx.agencyId}`,
        target: '[data-tour="qty"]',
        title: 'Count the shelf',
        text: 'Tap + for each piece on the shelf, or tap the box and type the number.',
        wait: { type: 'change', read: qtyTotal, debounce: 1400 },
      },
      {
        id: 'submit', at: STAFF_ENTRY, go: ctx => `/staff/agencies/${ctx.agencyId}`,
        target: '[data-tour="submit-stock"]',
        title: 'Send the count',
        text: (ctx, el) => `In a real shop staff count every product. When they are done, they tap ${buttonLabel(el, 'Submit Stock')}.`,
        wait: { type: 'click' },
      },
      {
        id: 'confirm', at: STAFF_ENTRY, noBack: true,
        target: '[data-tour="confirm-submit"]',
        title: (ctx, el) => `Tap ${buttonLabel(el, 'Confirm')}`,
        text: 'The owner sees this count straight away, wherever they are.',
        wait: { type: 'click' }, after: 1700,
      },
    ],
    outro: {
      icon: '✓',
      title: 'Count sent',
      text: "That's all your staff do: open an agency, count, submit. Now see what you get as the owner.",
      actions: [
        { label: 'Continue as the owner', go: 'chapter:owner', primary: true },
        { label: 'Explore all features', go: 'explore' },
        { label: 'Exit guide', go: 'exit' },
      ],
    },
  },

  owner: {
    id: 'owner',
    label: 'Owner',
    user: 'demo_admin',
    start: '/admin/dashboard',
    intro: {
      kicker: 'Part 2 of 2',
      title: "Now you're the owner",
      text: ctx => ctx.agencyName
        ? `This is your phone. You can be at home or on the road. Let's order from ${ctx.agencyName}, the agency your staff just counted.`
        : "This is your phone. You can be at home or on the road. Let's send an order to an agency.",
      button: "Let's order",
    },
    steps: [
      {
        id: 'nav', at: /^\/admin\/dashboard/, go: () => '/admin/dashboard',
        target: '[data-tour="nav-agencies"]',
        title: 'Tap Agencies',
        text: 'This is where you order from each agency.',
        wait: { type: 'route', test: OWNER_LIST },
      },
      {
        id: 'agency', at: OWNER_LIST, go: () => '/admin/agencies',
        target: ctx => [ctx.agencyId && `[data-tour="agency"][data-tour-id="${ctx.agencyId}"]`, '[data-tour="agency"]'],
        capture: agencyOf,
        title: (ctx, el) => `Tap ${el?.dataset.tourName ?? 'an agency'}`,
        text: (ctx, el) => ctx.agencyId && el?.dataset.tourId === ctx.agencyId
          ? 'The agency your staff just counted.'
          : 'Open any agency to see its stock.',
        wait: { type: 'route', test: OWNER_AGENCY },
      },
      {
        id: 'qty', at: OWNER_AGENCY, go: ctx => `/admin/agencies/${ctx.agencyId}`,
        target: '[data-tour="order-row"]',
        title: 'Choose how much to order',
        text: 'The number on the left is the stock your staff counted. Tap + to set how many to order.',
        wait: { type: 'change', read: orderTotal, debounce: 1400 },
      },
      {
        id: 'send', at: OWNER_AGENCY, go: ctx => `/admin/agencies/${ctx.agencyId}`,
        target: '[data-tour="send-order"]',
        title: 'Tap the green button',
        text: 'Your order is ready to send.',
        wait: { type: 'click' },
      },
      {
        id: 'open', at: OWNER_AGENCY, noBack: true,
        target: '[data-tour="open-whatsapp"]',
        title: 'Your message is already written',
        text: 'Every product and quantity, listed neatly. Tap Open WhatsApp.',
        wait: { type: 'click' }, after: 0, // hand over to the WhatsApp sheet at once
      },
      {
        // The demo asks for the visitor's own WhatsApp number here (DemoWhatsAppSheet); the guide waits.
        id: 'whatsapp', at: OWNER_AGENCY, hidden: true,
        wait: { type: 'event', names: ['sp:demo-wa-sent', 'sp:demo-wa-skip'], back: 'sp:demo-wa-close' },
        captureEvent: ev => ({ waSent: ev.type === 'sp:demo-wa-sent' }),
      },
    ],
    outro: {
      icon: '🎉',
      title: "That's Stock Portal",
      text: ctx => ctx.waSent
        ? 'Check your WhatsApp: tap send and the order lands in your chat, exactly as your agency would get it.'
        : 'Your staff count the shelf. You order on WhatsApp in one tap.',
      actions: [
        { label: 'Get Stock Portal for my shop', go: 'sales', primary: true },
        { label: 'See shop setup (3 steps)', go: 'chapter:setup' },
        { label: 'Explore all features', go: 'explore' },
      ],
    },
  },

  setup: {
    id: 'setup',
    label: 'Setup',
    user: 'demo_super',
    start: '/super/dashboard',
    intro: {
      kicker: 'Shop setup',
      title: 'Set up your shop once',
      text: 'Your agencies, products and staff logins are added once. We can do it for you, too.',
      button: 'Show me',
    },
    steps: [
      {
        id: 'products', at: /^\/super\/dashboard/, go: () => '/super/dashboard',
        target: '[data-tour="manage-products"]',
        title: 'Tap Products',
        text: 'All your products live here, each under its agency.',
        wait: { type: 'route', test: /^\/super\/products/ },
      },
      {
        id: 'bulk', at: /^\/super\/products/, go: () => '/super/products',
        target: '[data-tour="add-product"]',
        title: 'Add many at once',
        text: 'Tap Add, then Bulk Add, and paste your whole product list in one go.',
        wait: { type: 'next', label: 'Got it', then: '/super/dashboard' },
      },
      {
        id: 'orders', at: /^\/super\/dashboard/, go: () => '/super/dashboard',
        target: '[data-tour="report-whatsapp-orders"]',
        title: 'Every order is saved',
        text: 'Tap WhatsApp Orders to see every order sent to your agencies.',
        wait: { type: 'route', test: /^\/super\/orders/ },
      },
    ],
    outro: {
      icon: '✓',
      title: "You've seen it all",
      text: 'Staff count. You order on WhatsApp. Every count and order is saved.',
      actions: [
        { label: 'Get Stock Portal for my shop', go: 'sales', primary: true },
        { label: 'Watch again from the start', go: 'chapter:staff' },
        { label: 'Explore all features', go: 'explore' },
      ],
    },
  },
}

// WhatsApp number (with country code, digits only) that "Get Stock Portal for my shop" opens.
// VITE_SALES_WHATSAPP overrides it; set it to a blank space to hide the button.
export const SALES_WHATSAPP = (import.meta.env.VITE_SALES_WHATSAPP ?? '917010526681').replace(/\D/g, '')
export const salesLink = () =>
  `https://wa.me/${SALES_WHATSAPP}?text=${encodeURIComponent('Hi, I tried the Stock Portal demo and I would like it for my shop.')}`
