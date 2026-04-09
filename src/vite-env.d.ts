/// <reference types="vite/client" />

interface Window {
  Live2D?: {
    captureFrame?: boolean;
    captureName?: string;
  };
  __deskpetCleanupModelV3?: () => void;
  __deskpetStopLegacyLive2d?: () => void;
  loadModelV3?: () => void | Promise<void>;
  loadlive2d?: (
    canvasId: string,
    modelUrl: string,
    callback?: () => void,
  ) => void;
  process?: {
    platform: string;
  };
}
