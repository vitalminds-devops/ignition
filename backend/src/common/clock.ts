/** The current time; tests override the CLOCK provider to pin "today". */
export type Clock = () => Date;
export const CLOCK = Symbol('clock');
