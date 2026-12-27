import raw from './quality.generated.json';

interface QualityConfig {
  readonly crowd: { readonly copies: number; readonly simpler: number; readonly flat: number; readonly gone: number; readonly band: number; readonly margin: number; readonly shadowRoom: number; readonly shadowWithin: number };
  readonly close: { readonly near: number; readonly far: number; readonly most: number; readonly retry: readonly [first: number, longest: number] };
  readonly builder: { readonly cacheMegabytes: number };
}

/** `config/quality.yaml`, checked when it is compiled. */
export const QUALITY = raw as unknown as QualityConfig;
