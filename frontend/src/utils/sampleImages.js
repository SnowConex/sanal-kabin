// Generates clean sample PNG File objects on-device for instant demo testing
function canvasToFile(canvas, filename) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      resolve(new File([blob], filename, { type: 'image/png' }));
    }, 'image/png');
  });
}

export async function createSamplePersonFile() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 680;
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 0, 680);
  bg.addColorStop(0, '#1e2230');
  bg.addColorStop(1, '#12131a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 680);

  // Subtle studio spotlight
  const spot = ctx.createRadialGradient(256, 220, 20, 256, 240, 260);
  spot.addColorStop(0, 'rgba(168, 85, 247, 0.22)');
  spot.addColorStop(1, 'rgba(168, 85, 247, 0)');
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, 512, 680);

  // Stylized silhouette
  ctx.fillStyle = '#e5c6b0';
  ctx.beginPath();
  ctx.arc(256, 150, 48, 0, Math.PI * 2);
  ctx.fill();

  // Neck
  ctx.fillRect(238, 192, 36, 36);

  // Torso (neutral white tee)
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(160, 232);
  ctx.lineTo(352, 232);
  ctx.lineTo(385, 340);
  ctx.lineTo(342, 355);
  ctx.lineTo(328, 295);
  ctx.lineTo(328, 460);
  ctx.lineTo(184, 460);
  ctx.lineTo(184, 295);
  ctx.lineTo(170, 355);
  ctx.lineTo(127, 340);
  ctx.closePath();
  ctx.fill();

  // Jeans
  ctx.fillStyle = '#334155';
  ctx.fillRect(184, 460, 64, 190);
  ctx.fillRect(264, 460, 64, 190);

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '600 18px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Örnek Model', 256, 668);

  return canvasToFile(canvas, 'ornek-kisi.png');
}

export async function createSampleClothingFile(category = 'top') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#181820';
  ctx.fillRect(0, 0, 512, 512);

  const grad = ctx.createLinearGradient(120, 80, 392, 420);
  if (category === 'bottom') {
    grad.addColorStop(0, '#38bdf8');
    grad.addColorStop(1, '#3b82f6');
    ctx.fillStyle = grad;
    ctx.fillRect(156, 90, 90, 330);
    ctx.fillRect(266, 90, 90, 330);
    ctx.fillRect(156, 90, 200, 70);
  } else if (category === 'dress') {
    grad.addColorStop(0, '#ec4899');
    grad.addColorStop(1, '#a855f7');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(190, 90);
    ctx.lineTo(322, 90);
    ctx.lineTo(310, 200);
    ctx.lineTo(390, 420);
    ctx.lineTo(122, 420);
    ctx.lineTo(202, 200);
    ctx.closePath();
    ctx.fill();
  } else {
    grad.addColorStop(0, '#a855f7');
    grad.addColorStop(1, '#ec4899');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(150, 120);
    ctx.lineTo(362, 120);
    ctx.lineTo(420, 230);
    ctx.lineTo(365, 255);
    ctx.lineTo(335, 195);
    ctx.lineTo(335, 405);
    ctx.lineTo(177, 405);
    ctx.lineTo(177, 195);
    ctx.lineTo(147, 255);
    ctx.lineTo(92, 230);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '600 18px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  const label = category === 'bottom' ? 'Örnek Pantolon' : category === 'dress' ? 'Örnek Elbise' : 'Örnek Üst';
  ctx.fillText(label, 256, 476);

  return canvasToFile(canvas, `ornek-${category}.png`);
}
