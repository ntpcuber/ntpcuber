// What the notation page can ask of any 3D puzzle (the 3x3/2x2 cube or a shape puzzle).
export interface PuzzleHandle {
  /**
   * Adds a move, written as text, to the queue; moves play one after another.
   * Returns the move as the puzzle writes it (e.g. "R'"), or null if the
   * puzzle has no such move. `instant` skips the animation.
   */
  play: (text: string, instant?: boolean) => string | null
  /** Stops any turn and puts the puzzle back to solved. */
  reset: () => void
}
