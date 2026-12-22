"""Costruisce un video che imita un cubo mostrato alla fotocamera, una faccia per volta: luce calda, ombre, rumore,
leggera rotazione e dita sul bordo. Una barra in alto, fuori dal riquadro, indica alla prova quale faccia si sta vedendo."""
import cv2, numpy as np
ORDER = [2, 1, 5, 4, 0, 3]
REAL = [(20, 80, 190), (235, 235, 235), (250, 120, 30), (20, 155, 75), (245, 210, 30), (195, 25, 40)]  # RGB

def make(path, n, colors, seconds=1.6, fps=10):
    rng = np.random.default_rng(n); W, H = 640, 480
    out = cv2.VideoWriter(path, cv2.VideoWriter_fourcc(*'MJPG'), fps, (W, H))
    for k, f in enumerate(ORDER):
        size = 372; face = np.full((size, size, 3), 22, np.uint8); c = size / n
        for i in range(n * n):
            r, q = divmod(i, n); x, y, m = int(q * c), int(r * c), int(c * .07)
            cv2.rectangle(face, (x + m, y + m), (int(x + c) - m, int(y + c) - m), REAL[colors[f * n * n + i]], -1)
        img = np.full((H, W, 3), (120, 110, 100), np.uint8)
        a = np.deg2rad(rng.uniform(-3, 3)); p = np.array([[-1, -1], [1, -1], [1, 1], [-1, 1]]) * size / 2 @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])
        p = (p + rng.uniform(-6, 6, (4, 2)) + [W / 2, H / 2]).astype(np.float32)
        M = cv2.getPerspectiveTransform(np.float32([[0, 0], [size, 0], [size, size], [0, size]]), p)
        cv2.warpPerspective(face, M, (W, H), img, borderMode=cv2.BORDER_TRANSPARENT)
        g = rng.uniform(.7, 1.05) * np.linspace(1 + rng.uniform(-.12, .12), 1, W)[None, :, None]
        lit = np.clip((img / 255.) ** 2.2 * np.array([1.1, .92, .68]) * g, 0, 1) ** (1 / 2.2) * 255
        for _ in range(int(seconds * fps)):
            v = np.clip(lit + rng.normal(0, 6, lit.shape), 0, 255).astype(np.uint8)
            v[:20] = 0; v[:20, 40 + 90 * k:110 + 90 * k] = 255
            out.write(v[:, :, ::-1])
    out.release()
