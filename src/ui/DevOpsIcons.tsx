import type { SVGProps } from 'react';

export interface DevOpsIconProps extends SVGProps<SVGSVGElement> {
  readonly size?: number;
}

function SvgBase({
  name,
  size = 16,
  children,
  className,
  ...rest
}: DevOpsIconProps & { readonly name: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon={name}
      className={className ? `dt-icon ${className}` : 'dt-icon'}
      {...rest}
    >
      {children}
    </svg>
  );
}

export function IconCash(props: DevOpsIconProps) {
  return (
    <SvgBase name="cash" {...props}>
      <rect x="2" y="4.5" width="16" height="11" rx="2" />
      <circle cx="10" cy="10" r="2.6" />
      <path d="M5 10h.01M15 10h.01" />
    </SvgBase>
  );
}

export function IconBolt(props: DevOpsIconProps) {
  return (
    <SvgBase name="bolt" {...props}>
      <path d="M11 2 4.5 11H10l-1 7 6.5-9H10l1-7Z" />
    </SvgBase>
  );
}

export function IconThermo(props: DevOpsIconProps) {
  return (
    <SvgBase name="thermo" {...props}>
      <path d="M12 11.7V4.5a2 2 0 0 0-4 0v7.2a3.8 3.8 0 1 0 4 0Z" />
      <path d="M10 10.5V14" />
      <circle cx="10" cy="14.2" r="1.2" fill="currentColor" stroke="none" />
    </SvgBase>
  );
}

export function IconServer(props: DevOpsIconProps) {
  return (
    <SvgBase name="server" {...props}>
      <rect x="2.5" y="3" width="15" height="5.5" rx="1.4" />
      <rect x="2.5" y="11.5" width="15" height="5.5" rx="1.4" />
      <path d="M5.5 5.8h.01M5.5 14.3h.01M12 5.8h3M12 14.3h3" />
    </SvgBase>
  );
}

export function IconRack(props: DevOpsIconProps) {
  return (
    <SvgBase name="rack" {...props}>
      <rect x="4" y="2" width="12" height="16" rx="1.5" />
      <path d="M4 7h12M4 12h12M7 4.5h1M7 9.5h1M7 14.5h1" />
    </SvgBase>
  );
}

export function IconShop(props: DevOpsIconProps) {
  return (
    <SvgBase name="shop" {...props}>
      <path d="M3 4h2l1.8 8.2a1.4 1.4 0 0 0 1.4 1.1h6.8a1.4 1.4 0 0 0 1.3-1L18 6.5H6" />
      <circle cx="8.5" cy="16.5" r="1.1" />
      <circle cx="15" cy="16.5" r="1.1" />
    </SvgBase>
  );
}

export function IconResearch(props: DevOpsIconProps) {
  return (
    <SvgBase name="research" {...props}>
      <path d="M7.5 3h5M8.5 3v4.5L4.4 14.8A1.6 1.6 0 0 0 5.8 17h8.4a1.6 1.6 0 0 0 1.4-2.2L11.5 7.5V3" />
      <path d="M6.3 12.5h7.4" />
    </SvgBase>
  );
}

export function IconContracts(props: DevOpsIconProps) {
  return (
    <SvgBase name="contracts" {...props}>
      <path d="M5 2.8h7l3 3v11.4H5V2.8Z" />
      <path d="M12 2.8v3h3M7.5 9.5h5M7.5 12.8h5" />
    </SvgBase>
  );
}

export function IconLogs(props: DevOpsIconProps) {
  return (
    <SvgBase name="logs" {...props}>
      <rect x="2.5" y="3" width="15" height="14" rx="2" />
      <path d="m6 7.5 2.8 2.5L6 12.5M10.5 12.8H14" />
    </SvgBase>
  );
}

export function IconCoffee(props: DevOpsIconProps) {
  return (
    <SvgBase name="coffee" {...props}>
      <path d="M4 8h9.5v4.5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8Z" />
      <path d="M13.5 9.5h1.8a2 2 0 1 1 0 4h-1.8M7 3.5v2M10.2 3v2.5" />
    </SvgBase>
  );
}

export function IconNews(props: DevOpsIconProps) {
  return (
    <SvgBase name="news" {...props}>
      <rect x="2.5" y="3.5" width="12.5" height="13" rx="1.5" />
      <path d="M15 6.5h1.8a1 1 0 0 1 1 1v7.5a1.5 1.5 0 0 1-1.5 1.5H15M5.5 7h6.5M5.5 10h6.5M5.5 13h4" />
    </SvgBase>
  );
}

export function IconSoundOn(props: DevOpsIconProps) {
  return (
    <SvgBase name="sound-on" {...props}>
      <path d="M3.5 8h3L10.5 4.5v11L6.5 12h-3V8Z" />
      <path d="M13.5 7.2a4 4 0 0 1 0 5.6M15.8 5a7 7 0 0 1 0 10" />
    </SvgBase>
  );
}

export function IconSoundOff(props: DevOpsIconProps) {
  return (
    <SvgBase name="sound-off" {...props}>
      <path d="M3.5 8h3L10.5 4.5v11L6.5 12h-3V8Z" />
      <path d="m13 8 4 4M17 8l-4 4" />
    </SvgBase>
  );
}

export function IconEye(props: DevOpsIconProps) {
  return (
    <SvgBase name="eye" {...props}>
      <path d="M2 10s3.2-5 8-5 8 5 8 5-3.2 5-8 5-8-5-8-5Z" />
      <circle cx="10" cy="10" r="2.2" />
    </SvgBase>
  );
}

export function IconFlame(props: DevOpsIconProps) {
  return (
    <SvgBase name="flame" {...props}>
      <path d="M10.5 2.5s4 3.4 4 7.8a4.5 4.5 0 1 1-9 0c0-1.9.9-3.6 2-4.8.1 1.4.8 2.2 1.6 2.5-.2-2 .5-3.9 1.4-5.5Z" />
    </SvgBase>
  );
}

export function IconZoomIn(props: DevOpsIconProps) {
  return (
    <SvgBase name="zoom-in" {...props}>
      <path d="M10 4.5v11M4.5 10h11" />
    </SvgBase>
  );
}

export function IconZoomOut(props: DevOpsIconProps) {
  return (
    <SvgBase name="zoom-out" {...props}>
      <path d="M4.5 10h11" />
    </SvgBase>
  );
}

export function IconCenter(props: DevOpsIconProps) {
  return (
    <SvgBase name="center" {...props}>
      <circle cx="10" cy="10" r="4.5" />
      <path d="M10 2.5v2.5M10 15v2.5M2.5 10H5M15 10h2.5" />
    </SvgBase>
  );
}

export function IconAlert(props: DevOpsIconProps) {
  return (
    <SvgBase name="alert" {...props}>
      <path d="M10 3 2.6 16h14.8L10 3Z" />
      <path d="M10 8v3.6M10 14h.01" />
    </SvgBase>
  );
}

export function IconPackage(props: DevOpsIconProps) {
  return (
    <SvgBase name="package" {...props}>
      <path d="m10 2.5 6.8 3.6v7.8L10 17.5l-6.8-3.6V6.1L10 2.5Z" />
      <path d="M3.2 6.1 10 9.8l6.8-3.7M10 9.8v7.7" />
    </SvgBase>
  );
}

export function IconShield(props: DevOpsIconProps) {
  return (
    <SvgBase name="shield" {...props}>
      <path d="M10 2.5 16.5 5v4.8c0 3.7-2.6 6.4-6.5 7.7-3.9-1.3-6.5-4-6.5-7.7V5L10 2.5Z" />
      <path d="m7.5 10 1.8 1.8 3.4-3.6" />
    </SvgBase>
  );
}

export function IconEra(props: DevOpsIconProps) {
  return (
    <SvgBase name="era" {...props}>
      <path d="m10 2.8 7 3.8-7 3.8-7-3.8 7-3.8Z" />
      <path d="m3 10.2 7 3.8 7-3.8M3 13.7l7 3.8 7-3.8" />
    </SvgBase>
  );
}

export function IconProfile(props: DevOpsIconProps) {
  return (
    <SvgBase name="profile" {...props}>
      <circle cx="10" cy="6.8" r="3" />
      <path d="M4 16.8a6 6 0 0 1 12 0" />
    </SvgBase>
  );
}

export function IconNetwork(props: DevOpsIconProps) {
  return (
    <SvgBase name="network" {...props}>
      <circle cx="10" cy="4.5" r="2" />
      <circle cx="4.5" cy="14.5" r="2" />
      <circle cx="15.5" cy="14.5" r="2" />
      <path d="M10 6.5v3.2L4.5 12.5M10 9.7l5.5 2.8" />
    </SvgBase>
  );
}

export function IconCooling(props: DevOpsIconProps) {
  return (
    <SvgBase name="cooling" {...props}>
      <path d="M10 2.5v15M2.5 10h15M4.8 4.8l10.4 10.4M15.2 4.8 4.8 15.2" />
      <circle cx="10" cy="10" r="2.2" fill="currentColor" stroke="none" />
    </SvgBase>
  );
}

export function IconCharts(props: DevOpsIconProps) {
  return (
    <SvgBase name="charts" {...props}>
      <path d="M3 16.5h14" />
      <path d="M5.5 16.5v-4.5M10 16.5V7.5M14.5 16.5v-7" />
    </SvgBase>
  );
}

export function IconLeaf(props: DevOpsIconProps) {
  return (
    <SvgBase name="leaf" {...props}>
      <path d="M16 4c-5.5 0-11 2.8-11 9 0 1.4.4 2.5 1 3.3 4.8-.6 9.8-3.8 10-12.3Z" />
      <path d="M4.5 16.5 12 9" />
    </SvgBase>
  );
}

export function IconAutomation(props: DevOpsIconProps) {
  return (
    <SvgBase name="automation" {...props}>
      <rect x="2.5" y="3" width="6" height="5" rx="1.2" />
      <rect x="11.5" y="12" width="6" height="5" rx="1.2" />
      <path d="M8.5 5.5h4a2 2 0 0 1 2 2V12" />
      <path d="m12.5 10 2 2 2-2" />
    </SvgBase>
  );
}

export function IconCrew(props: DevOpsIconProps) {
  return (
    <SvgBase name="crew" {...props}>
      <circle cx="7.2" cy="7" r="2.6" />
      <path d="M2.5 16.2a4.7 4.7 0 0 1 9.4 0" />
      <circle cx="13.8" cy="7.8" r="2" />
      <path d="M12.4 16.2a3.7 3.7 0 0 1 5.1-2.5" />
    </SvgBase>
  );
}
