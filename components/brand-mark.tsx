import Image from 'next/image';

type BrandMarkProps = {
  className: string;
};

export function BrandMark({ className }: BrandMarkProps) {
  return (
    <Image
      src="/brand/royal-it-mark.png"
      alt=""
      width={248}
      height={366}
      className={`shrink-0 object-contain ${className}`}
    />
  );
}
