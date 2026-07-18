/**
 * Seat placement math shared by the table layout and the animation
 * director (gun aim / rim-light travel). The layout is rotated per viewer:
 * `anchorSeat` (the viewing player's seat) always sits at the BOTTOM of
 * the table; other seats progress clockwise from there. All angle math
 * uses standard screen convention: 0deg = pointing right (+x),
 * 90deg = pointing down (+y).
 */

export function seatAngleDeg(seat: number, playerCount: number, anchorSeat = 0): number {
  if (playerCount <= 0) return 90;
  return (360 / playerCount) * (seat - anchorSeat) + 90;
}

export interface SeatPosition {
  leftPct: number;
  topPct: number;
  angleDeg: number;
}

export function seatPosition(
  seat: number,
  playerCount: number,
  anchorSeat = 0,
  radiusXPct = 38,
  radiusYPct = 35,
): SeatPosition {
  const angleDeg = seatAngleDeg(seat, playerCount, anchorSeat);
  const rad = (angleDeg * Math.PI) / 180;
  return {
    leftPct: 50 + Math.cos(rad) * radiusXPct,
    topPct: 50 + Math.sin(rad) * radiusYPct,
    angleDeg,
  };
}
