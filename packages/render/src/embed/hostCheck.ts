/**
 * The checks every `Host` has to pass, for a host's own tests. They need a page (a DOM and a pointer event), so they run
 * in a browser; see `contract` for what each one rests on.
 */
export { contract } from '../hostContract';
export type { HostDriver } from '../hostContract';
