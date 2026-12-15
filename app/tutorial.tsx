import { BookOpen } from "lucide-react";
import { ROUND_DRAW_SECONDS, TIEBREAKER_DRAW_SECONDS } from "../lib/game";

export function MatchTutorial() {
  return <details className="tutorial">
    <summary><BookOpen size={17} aria-hidden /> Match tutorial</summary>
    <ol>
      <li><strong>Set up a match.</strong> Create a room or join with a code. The host can invite friends or add bots until there are 4, 6, or 8 players. Add three bots to play solo.</li>
      <li><strong>Draw your secret word.</strong> You and your partner get the same prompt. In a regular round, you have {ROUND_DRAW_SECONDS / 60} minutes. Submit when ready or let the timer submit your sketch.</li>
      <li><strong>Read the score.</strong> Similarity is worth half the pair’s score. Each player’s drawing accuracy is worth a quarter. Your pair’s rank earns points for both players.</li>
      <li><strong>Play for the top spot.</strong> Partners change each round and points follow you. If players tie for first, they get a new word and {TIEBREAKER_DRAW_SECONDS / 60} minutes to draw it.</li>
    </ol>
  </details>;
}

export function DrawingTutorial() {
  return <details className="tutorial drawing-tutorial">
    <summary><BookOpen size={17} aria-hidden /> Drawing tutorial</summary>
    <ol>
      <li><strong>Outline.</strong> Pick <b>Brush</b> and a color, then drag with your mouse or finger. Use the <b>Size</b> slider for thin lines or broad strokes.</li>
      <li><strong>Draw a shape.</strong> Pick the line, rectangle, circle, or triangle tool. Drag across the canvas to size the shape, then release to place it.</li>
      <li><strong>Fill.</strong> Close the outline, choose a color and tap inside it with the <b>Paint bucket</b>. Try a green leaf on a red apple. Use <b>White</b> for highlights on colored areas.</li>
      <li><strong>Fix and submit.</strong> Use <b>Eraser</b> to remove marks, <b>Undo</b> to reverse the last change, <b>Redo</b> to bring it back, or <b>Clear canvas</b> to start over. Select <b>Submit drawing</b> when ready.</li>
    </ol>
  </details>;
}
