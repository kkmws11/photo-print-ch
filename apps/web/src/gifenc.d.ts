/**
 * gifenc ships no TypeScript declarations. The parts of its API the booth uses
 * are declared here; keep this in sync with node_modules/gifenc/README.md when
 * bumping the dependency.
 */
declare module 'gifenc' {
  export interface GifPaletteEntry extends Array<number> {}

  export interface GifFrameOptions {
    palette?: GifPaletteEntry[];
    /** Frame delay in milliseconds; the encoder rounds to centiseconds. */
    delay?: number;
    /** Loop count. 0 (the default) loops forever. */
    repeat?: number;
    dispose?: number;
    transparent?: boolean;
    transparentIndex?: number;
    colorDepth?: number;
  }

  export interface GifEncoderInstance {
    writeFrame(index: Uint8Array, width: number, height: number, options?: GifFrameOptions): void;
    finish(): void;
    /** The finished GIF file contents. */
    bytes(): Uint8Array;
  }

  export function GIFEncoder(options?: { initialCapacity?: number; auto?: boolean }): GifEncoderInstance;
  export function quantize(
    data: Uint8ClampedArray | Uint8Array,
    maxColors: number,
    options?: { format?: 'rgb565' | 'rgb444' | 'rgba4444'; useSqrt?: boolean }
  ): GifPaletteEntry[];
  export function applyPalette(
    data: Uint8ClampedArray | Uint8Array,
    palette: GifPaletteEntry[],
    format?: 'rgb565' | 'rgb444' | 'rgba4444'
  ): Uint8Array;
}
