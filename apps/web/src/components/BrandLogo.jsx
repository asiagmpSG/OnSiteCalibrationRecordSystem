/**
 * The website logo: the Asia GMP logo with "On Site / Calibration" beside it in Anton,
 * O, S and C larger (design board K, 22 Dec 2026). `height` is the logo image height in px;
 * the text scales with it so the two lines stay about as tall as the logo.
 * tone="light": white logo and text, for the dark sidebar (white copy of the logo in public/).
 */
export default function BrandLogo({ height = 42, tone = 'dark' }) {
  const light = tone === 'light';
  return (
    <span className={`brand-logo${light ? ' light' : ''}`} style={{ '--logo-h': `${height}px` }}>
      <img src={light ? '/agmp-logo-white.png' : '/api/assets/agmp-logo.png'} alt="Asia GMP" />
      <span className="brand-name" aria-label="On Site Calibration">
        <span aria-hidden="true"><span className="ini">O</span>n <span className="ini">S</span>ite</span>
        <span aria-hidden="true"><span className="ini">C</span>alibration</span>
      </span>
    </span>
  );
}
