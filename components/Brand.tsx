import { ArrowUpRight, Phone } from 'lucide-react';

export function BrandLogo() {
  return (
    <span className="brand-logo" aria-label="RFE Foam Equipment">
      <span className="brand-logo-frame">
        <img
          className="brand-logo-img"
          src="/assets/aistudio/Screenshot_2026-11-18_075013_061eabe2.png"
          width={277}
          height={91}
          alt="RFE Foam Equipment"
        />
      </span>
    </span>
  );
}

export function ShopHeader() {
  return (
    <header className="shop-header">
      <div className="site-width">
        <BrandLogo />
        <div className="shop-links">
          <a href="https://www.rfefoamequipment.com/" target="_blank" rel="noopener noreferrer">
            Equipment <ArrowUpRight size={16} />
          </a>
          <a href="tel:2604149691" aria-label="Call the shop at 260-414-9691">
            <Phone size={18} /><span>260-414-9691</span>
          </a>
        </div>
      </div>
    </header>
  );
}
