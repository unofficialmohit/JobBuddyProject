/**
 * JobBuddy colours: "pine and paper", converted from the web app's tokens (apps/web/src/app/globals.css)
 * so web and app look like one product. State colours are only for meaning (email status, match bucket).
 */
export const lightColors = {
  background: '#f8f7f2',
  text: '#141d19',
  card: '#fefdfb',
  /** words, icons and lines in the app's colour */
  primary: '#095b41',
  /** areas in the app's colour, such as a button, and what stands on them; `primary` too, unless that is a bright one */
  fill: '#095b41',
  onFill: '#fbfaf6',
  secondary: '#eaece4',
  muted: '#eeede7',
  textDim: '#505b56',
  accent: '#d9f0e5',
  onAccent: '#11241c',
  danger: '#c22826',
  border: '#dedcd5',
  input: '#d6d4cc',
  ring: '#288463',
  rail: '#123226',
  onRail: '#eaf1e9',
  railDim: '#a8beb1',
  railActive: '#1e4334',
  stateDraft: '#6a746f',
  stateQueued: '#c48225',
  stateSent: '#316ca5',
  stateReplied: '#1d7d3e',
  stateBounced: '#c22826',
  stateCancelled: '#99a09d',
  fitQualified: '#056641',
  fitReview: '#b17000',
  fitRejected: '#808984',
};

export type Colors = { [K in keyof typeof lightColors]: string };

export const darkColors: Colors = {
  background: '#0c120f',
  text: '#edebe5',
  card: '#121a17',
  primary: '#75c59b',
  fill: '#75c59b',
  onFill: '#09140f',
  secondary: '#1f2924',
  muted: '#1c2420',
  textDim: '#9da7a2',
  accent: '#1d3028',
  onAccent: '#ebf0ea',
  danger: '#ef6661',
  border: '#ffffff1c',
  input: '#ffffff29',
  ring: '#5da37f',
  rail: '#030c07',
  onRail: '#e0e7df',
  railDim: '#92a399',
  railActive: '#0d251b',
  stateDraft: '#97a19b',
  stateQueued: '#e8aa4e',
  stateSent: '#73a9e1',
  stateReplied: '#69c27e',
  stateBounced: '#f2716a',
  stateCancelled: '#757c79',
  fitQualified: '#75c59b',
  fitReview: '#e4ac59',
  fitRejected: '#7a837e',
};
