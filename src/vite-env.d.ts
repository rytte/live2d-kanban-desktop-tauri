/// <reference types="vite/client" />

interface Window {
  Live2D?: {
    captureFrame?: boolean;
    captureName?: string;
  };
  loadModelV3?: () => void;
  loadlive2d?: (
    canvasId: string,
    modelUrl: string,
    callback?: () => void,
  ) => void;
  process?: {
    platform: string;
  };
}
