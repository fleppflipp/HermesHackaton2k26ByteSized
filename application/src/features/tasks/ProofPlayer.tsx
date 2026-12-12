import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect } from "react";

import { useUiStyles } from "@/components/ui";

type PlayerProps = {
  media: { uri: string; headers?: Record<string, string> };
  ready: () => void;
  fail: (failed: boolean) => void;
};

export function duration(seconds: number) {
  const total = Math.round(seconds);
  return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
}

export function Movie({ media, ready, fail }: PlayerProps) {
  const player = useVideoPlayer(media);
  useEffect(() => {
    const listener = player.addListener("statusChange", ({ status }) => {
      if (status === "error") fail(true);
    });
    return () => listener.remove();
  }, [player, fail]);
  const ui = useUiStyles();
  return <VideoView style={ui.proof} player={player} nativeControls onFirstFrameRender={ready} contentFit="contain" />;
}
