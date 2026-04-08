import { convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import "./bubble.css";
import { readSettings, subscribeSettings } from "./shared/preferences";
import { restoreFromBubble } from "./shared/windows";

function BubbleApp() {
  const [bubblePath, setBubblePath] = useState(readSettings().localBubblePath);

  useEffect(() => {
    return subscribeSettings((settings) => {
      setBubblePath(settings.localBubblePath);
    });
  }, []);

  return (
    <div
      className="bubble-root"
      data-tauri-drag-region
      onMouseDown={(event) => {
        if (event.button !== 0 || event.target !== event.currentTarget) {
          return;
        }

        void getCurrentWindow().startDragging();
      }}
    >
      <button
        className="PTBox bubble-hitbox"
        onClick={() => {
          void restoreFromBubble();
        }}
        style={
          bubblePath
            ? {
                backgroundImage: `url(${convertFileSrc(bubblePath)})`,
              }
            : undefined
        }
        type="button"
      />
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <BubbleApp />,
);
