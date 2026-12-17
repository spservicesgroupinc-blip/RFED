import { ArrowUpRight, Phone } from 'lucide-react';

export function BrandLogo() {
  return <img className="brand-logo" src="/assets/rfe-logo.png" width={316} height={101}
    alt="RFE Foam Equipment. Innovative Equipment Solutions." />;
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
