export const $=selector=>document.querySelector(selector)

// Let the browser handle modified clicks such as opening a link in a new tab.
export const isPlainClick=event=>!(event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)

export const today=()=>new Date().toISOString().slice(0,10)
