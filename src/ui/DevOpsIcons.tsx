import type { ReactNode, SVGProps } from 'react';

export interface DevOpsIconProps extends SVGProps<SVGSVGElement> {
  readonly size?: number;
}

const INK = '#121d29';

/**
 * Merges horizontal runs of identical palette keys into minimal crisp SVG rects.
 * Each row is expected to be 16 chars wide on a 16x16 pixel-art grid.
 */
function renderPixelGrid(
  rows: readonly string[],
  palette: Readonly<Record<string, string>>,
): ReactNode[] {
  const rects: ReactNode[] = [];
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      const fill = palette[ch];
      if (!fill) {
        x += 1;
        continue;
      }
      let run = 1;
      while (x + run < row.length && row[x + run] === ch) {
        run += 1;
      }
      rects.push(<rect key={`${y}_${x}`} x={x} y={y} width={run} height={1} fill={fill} />);
      x += run;
    }
  }
  return rects;
}

function PixelSvg({
  name,
  size = 16,
  rows,
  palette,
  className,
  ...rest
}: DevOpsIconProps & {
  readonly name: string;
  readonly rows: readonly string[];
  readonly palette: Readonly<Record<string, string>>;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      shapeRendering="crispEdges"
      aria-hidden="true"
      data-icon={name}
      className={className ? `dt-icon ${className}` : 'dt-icon'}
      {...rest}
    >
      {renderPixelGrid(rows, palette)}
    </svg>
  );
}

export function IconCash(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="cash"
      {...props}
      palette={{
        K: INK,
        G: '#22c55e',
        L: '#4ade80',
        H: '#86efac',
        D: '#15803d',
        W: '#f0fdf4',
      }}
      rows={[
        '................',
        '................',
        '...KKKKKKKKKKKK.',
        '..KLLLLLLLLLLGK.',
        '.KKKKKKKKKKKKDG.',
        'KLLLLLLLLLLGKDG.',
        'KLGGGGGGGGDGKDG.',
        'KLGGHWWLGGDGKDG.',
        'KLGGWLLWGGDGKDK.',
        'KLGGHWWLGGDGKK..',
        'KLGGGGGGGGDGK...',
        'KDDDDDDDDDDDK...',
        '.KKKKKKKKKKK....',
        '................',
        '................',
        '................',
      ]}
    />
  );
}

export function IconBolt(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="bolt"
      {...props}
      palette={{
        K: INK,
        Y: '#ffd24d',
        A: '#f59e0b',
        D: '#b97510',
        W: '#fffbeb',
      }}
      rows={[
        '.......KKKKK....',
        '......KWWWWK....',
        '.....KWWYYK.....',
        '....KWWYYK......',
        '...KWWYYKKKKK...',
        '..KYYYYYYYYAK...',
        '..KDDDDDYYAAK...',
        '.......KYYAK....',
        '......KYYAK.....',
        '.....KYYAK......',
        '....KYYDK.......',
        '...KYYDK........',
        '...KADK.........',
        '....KK..........',
        '................',
        '................',
      ]}
    />
  );
}

export function IconThermo(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="thermo"
      {...props}
      palette={{
        K: INK,
        W: '#e2e8f0',
        G: '#94a3b8',
        R: '#ef4444',
        L: '#fca5a5',
        D: '#991b1b',
      }}
      rows={[
        '......KKKK......',
        '.....KWWWWK.....',
        '.....KWGGWK..KK.',
        '.....KWRRWK.....',
        '.....KWRRWK..KK.',
        '.....KWRRWK.....',
        '.....KWRRWK..KK.',
        '.....KWRRWK.....',
        '....KWWLLWWK....',
        '...KWLLRRDRWK...',
        '...KWLRRRDRWK...',
        '...KWRRRRDRWK...',
        '...KWDDDDDDWK...',
        '....KWWWWWWK....',
        '.....KKKKKK.....',
        '................',
      ]}
    />
  );
}

export function IconServer(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="server"
      {...props}
      palette={{
        K: INK,
        L: '#698eb2',
        M: '#426487',
        D: '#243447',
        S: '#19293a',
        G: '#4ade80',
        C: '#38bdf8',
      }}
      rows={[
        '.KKKKKKKKKKKKKK.',
        'KLLLLLLLLLLLLLLK',
        'KMGDSCSSSSSSSSDK',
        'KMDDSGDSSSSSSSDK',
        'KDDDDDDDDDDDDDDK',
        '.KKKKKKKKKKKKKK.',
        'KLLLLLLLLLLLLLLK',
        'KMGDSCSSSSSSSSDK',
        'KMDDSGDSSSSSSSDK',
        'KDDDDDDDDDDDDDDK',
        '.KKKKKKKKKKKKKK.',
        'KLLLLLLLLLLLLLLK',
        'KMCDSSSSSSGSDDDK',
        'KMDDSCSSSSSSSSDK',
        'KDDDDDDDDDDDDDDK',
        '.KKKKKKKKKKKKKK.',
      ]}
    />
  );
}

export function IconRack(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="rack"
      {...props}
      palette={{
        K: INK,
        L: '#95a3b0',
        M: '#5f6e7d',
        B: '#364657',
        D: '#1d2834',
        G: '#4ade80',
        C: '#38bdf8',
        A: '#fbbf24',
      }}
      rows={[
        '..KKKKKKKKKKKK..',
        '..KLLLLLLLLLLK..',
        '..KMCCCCCCCCMK..',
        '..KBBBBBBBBBBK..',
        '..KBDGSDDDDDDK..',
        '..KBBBBBBBBBBK..',
        '..KBDCSDDDDDDK..',
        '..KBBBBBBBBBBK..',
        '..KBDGSDDDDDDK..',
        '..KBBBBBBBBBBK..',
        '..KBDASDDDDDDK..',
        '..KBBBBBBBBBBK..',
        '..KBDDDDDDDDDK..',
        '..KMMMMMMMMMMK..',
        '..KKK......KKK..',
        '................',
      ]}
    />
  );
}

export function IconTelemetryTag(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="telemetry_tag"
      {...props}
      palette={{
        K: INK,
        W: '#f8fafc',
        B: '#38bdf8',
        D: '#1e293b',
        G: '#4ade80',
      }}
      rows={[
        '................',
        '.KKKKKKKKKKKKKK.',
        'KWWWWWWWWWWWWWWK',
        'KWBBBBBBBBBBBBWK',
        'KWDGDDWWDDDDDDWK',
        'KWDDDDWWDDDDDDWK',
        'KWWWWWWWWWWWWWWK',
        'KWDWWDDDDDDWDDWK',
        'KWWWWWWWWWWWWWWK',
        '.KKKKKKKKKKKKKK.',
        '......KKKK......',
        '.......KK.......',
        '................',
        '................',
        '................',
        '................',
      ]}
    />
  );
}

export function IconShop(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="shop"
      {...props}
      palette={{
        K: INK,
        R: '#ef4444',
        L: '#f87171',
        H: '#fca5a5',
        D: '#b91c1c',
        S: '#991b1b',
        A: '#fde68a',
      }}
      rows={[
        '....KK....KK....',
        '...KAAK..KAAK...',
        '...KAK....KAK...',
        '..KAK......KAK..',
        '.KKKKKKKKKKKKKK.',
        'KHHHHHHHHHHHHLLK',
        'KRRRRRRRRRRRRRDK',
        '.KDRDRDRDRDRDRK.',
        '.KLRLRLRLRLRLDK.',
        '.KDRDRDRDRDRDSK.',
        '..KLRLRLRLRLDK..',
        '..KDRDRDRDRDSK..',
        '..KSSSSSSSSSSK..',
        '...KKKKKKKKKK...',
        '................',
        '................',
      ]}
    />
  );
}

export function IconResearch(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="research"
      {...props}
      palette={{
        K: INK,
        G: '#e2e8f0',
        S: '#94a3b8',
        C: '#38bdf8',
        B: '#0284c7',
        L: '#bae6fd',
        W: '#f8fafc',
      }}
      rows={[
        '.....KKKKKK.....',
        '....KGGGGGGK....',
        '.....KGSGSK.....',
        '.....KGSGSK.....',
        '.....KGWSGK.....',
        '....KGGWSGGK....',
        '...KGGLLLLGGK...',
        '..KGCCCCCCCCGK..',
        '.KGCLLCCCCCBCGK.',
        '.KCCCCCCCCBBCGK.',
        '.KCBCCCCCCBBCGK.',
        '.KBBBBBBBBBBBGK.',
        '..KBBBBBBBBBGK..',
        '...KKKKKKKKKK...',
        '..KKK..KK..KKK..',
        '..KKK..KK..KKK..',
      ]}
    />
  );
}

export function IconContracts(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="contracts"
      {...props}
      palette={{
        K: INK,
        B: '#c58f58',
        D: '#8a5e36',
        W: '#f8fafc',
        P: '#dbeafe',
        M: '#94a3b8',
        G: '#22c55e',
        L: '#4ade80',
        S: '#cbd5e1',
      }}
      rows={[
        '.....KKKKKK.....',
        '..KKKSSSSSSKKK..',
        '.KBBKSMMMMSKBK..',
        '.KBBKKKKKKKKBK..',
        '.KBKWWWWWWWWKBK.',
        '.KBKWGGWMMMWKBK.',
        '.KBKWWLWMMMWKBK.',
        '.KBKWWWWWWWWKBK.',
        '.KBKWGGWMMMWKBK.',
        '.KBKWWLWMMMWKBK.',
        '.KBKWWWWWWWWKBK.',
        '.KBKWPPWMMMWKBK.',
        '.KDKPPPPPPPPKDK.',
        '.KDDKKKKKKKKDDK.',
        '..KKKKKKKKKKKK..',
        '................',
      ]}
    />
  );
}

export function IconLogs(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="logs"
      {...props}
      palette={{
        K: INK,
        L: '#698eb2',
        M: '#3b5673',
        S: '#0c1826',
        G: '#4ade80',
        C: '#38bdf8',
      }}
      rows={[
        'KKKKKKKKKKKKKKKK',
        'KLLLLLLLLLLLLLLK',
        'KMSSSSSSSSSSSSMK',
        'KMSCGSSSSSSSSSMK',
        'KMSSCGSSSSSSCSMK',
        'KMSCGSSSSSSSSSMK',
        'KMSSSSSSSSGGGGMK',
        'KMSSSSSSSSSSSSMK',
        'KMSCCCCCCCSSSSMK',
        'KMSSSSSSSSSSSSMK',
        'KMSGGGGSSSSSSSMK',
        'KMSSSSSSSSSSSSMK',
        'KMMMMMMMMMMMMMMK',
        'KKKKKKKKKKKKKKKK',
        '................',
        '................',
      ]}
    />
  );
}

export function IconCoffee(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="coffee"
      {...props}
      palette={{
        K: INK,
        W: '#f8fafc',
        L: '#dbeafe',
        S: '#94a3b8',
        C: '#8a5e36',
        D: '#5c3a1e',
        V: '#e2e8f0',
      }}
      rows={[
        '....KV...KV.....',
        '.....KV...KV....',
        '....KV...KV.....',
        '................',
        '..KKKKKKKKKKK...',
        '.KLLCCCCCCCCLK..',
        '.KWDDDDDDDDDWKK.',
        '.KWWWWWWWWWWWLKK',
        '.KWWWWWWWWWWWSKK',
        '.KWWWWWWWWWWWLKK',
        '.KWWWWWWWWWWWSK.',
        '..KLLLLLLLLLSK..',
        '..KSSSSSSSSSSK..',
        '...KKKKKKKKKK...',
        '.KKKKKKKKKKKKKK.',
        '..KKKKKKKKKKKK..',
      ]}
    />
  );
}

export function IconNews(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="news"
      {...props}
      palette={{
        K: INK,
        P: '#f4f1ea',
        S: '#d6d0c2',
        I: '#1f2937',
        M: '#64748b',
      }}
      rows={[
        '.KKKKKKKKKKKKKK.',
        'KPPPPPPPPPPPPPPK',
        'KPIIIIIIIIIIIIPK',
        'KPPPPPPPPPPPPPPK',
        'KPIIIPPMMMMMMPPK',
        'KPIIIPPPPPPPPPPK',
        'KPIIIPPMMMMMMPPK',
        'KPPPPPPPPPPPPPPK',
        'KPMMMMMPPMMMMPPK',
        'KPPPPPPPPPPPPPPK',
        'KPMMMMMPPMMMMPPK',
        'KPPPPPPPPPPPPPPK',
        'KSSSSSSSSSSSSSSK',
        '.KKKKKKKKKKKKKK.',
        '................',
        '................',
      ]}
    />
  );
}

export function IconSoundOn(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="sound-on"
      {...props}
      palette={{
        K: INK,
        L: '#dbeafe',
        M: '#94a3b8',
        C: '#38bdf8',
      }}
      rows={[
        '.......KK.......',
        '......KLLK..K...',
        '.....KLLLK..CK..',
        '..KKKLLLLK...CK.',
        '.KLLLLLLLK.K.CK.',
        '.KLLLLMMMK.CKCK.',
        '.KMMMMMMMK.CKCK.',
        '.KMMMMMMMK.CKCK.',
        '.KMMMMMMMK.K.CK.',
        '..KKKMMMMK...CK.',
        '.....KMMMK..CK..',
        '......KMMK..K...',
        '.......KK.......',
        '................',
        '................',
        '................',
      ]}
    />
  );
}

export function IconSoundOff(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="sound-off"
      {...props}
      palette={{
        K: INK,
        L: '#cbd5e1',
        M: '#64748b',
        R: '#f87171',
      }}
      rows={[
        '.......KK.......',
        '......KLLK......',
        '.....KLLLK......',
        '..KKKLLLLK.K..K.',
        '.KLLLLLLLK.RK.R.',
        '.KLLLLMMMK..RR..',
        '.KMMMMMMMK..RR..',
        '.KMMMMMMMK.R..R.',
        '.KMMMMMMMK.K..K.',
        '..KKKMMMMK......',
        '.....KMMMK......',
        '......KMMK......',
        '.......KK.......',
        '................',
        '................',
        '................',
      ]}
    />
  );
}

export function IconEye(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="eye"
      {...props}
      palette={{
        K: INK,
        W: '#f8fafc',
        C: '#38bdf8',
        B: '#0284c7',
      }}
      rows={[
        '................',
        '................',
        '................',
        '.....KKKKKK.....',
        '...KKWWWWWWKK...',
        '..KWWWBCCWWWK...',
        '.KWWWBKCCWWWWK..',
        '.KWWWBCCCWWWWK..',
        '.KWWWBBBBWWWWK..',
        '..KWWWWWWWWWK...',
        '...KKWWWWWWKK...',
        '.....KKKKKK.....',
        '................',
        '................',
        '................',
        '................',
      ]}
    />
  );
}

export function IconFlame(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="flame"
      {...props}
      palette={{
        K: INK,
        R: '#ef4444',
        O: '#f97316',
        Y: '#ffd24d',
        W: '#fffbeb',
      }}
      rows={[
        '.......KK.......',
        '......KRRK......',
        '.....KROORK.....',
        '....KROOORK.....',
        '....KROOYORK..K.',
        '...KROOYYOORKRK.',
        '..KROOYYYYOORRK.',
        '..KROOYYWYYOORK.',
        '..KROYYWWWYOORK.',
        '..KROYYWWWYOORK.',
        '...KROYYYYYORK..',
        '...KRRROOORRRK..',
        '....KRRRRRRRK...',
        '.....KKKKKKK....',
        '................',
        '................',
      ]}
    />
  );
}

export function IconZoomIn(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="zoom-in"
      {...props}
      palette={{
        K: INK,
        W: '#f8fafc',
        L: '#bae6fd',
      }}
      rows={[
        '................',
        '................',
        '......KKKK......',
        '......KWLK......',
        '......KWLK......',
        '......KWLK......',
        '..KKKKKWLKKKKK..',
        '..KWWWWWWWWWLK..',
        '..KLLLLWWLLLLK..',
        '..KKKKKWLKKKKK..',
        '......KWLK......',
        '......KWLK......',
        '......KWLK......',
        '......KKKK......',
        '................',
        '................',
      ]}
    />
  );
}

export function IconZoomOut(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="zoom-out"
      {...props}
      palette={{
        K: INK,
        W: '#f8fafc',
        L: '#bae6fd',
      }}
      rows={[
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '..KKKKKKKKKKKK..',
        '..KWWWWWWWWWWK..',
        '..KLLLLLLLLLLK..',
        '..KKKKKKKKKKKK..',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
      ]}
    />
  );
}

export function IconCenter(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="center"
      {...props}
      palette={{
        K: INK,
        W: '#f8fafc',
        C: '#38bdf8',
      }}
      rows={[
        '......KKKK......',
        '......KWWK......',
        '....KKKWWKKK....',
        '...KWK.WW.KWK...',
        '..KWK..KK..KWK..',
        '..KK..KCCK..KK..',
        'KKKK..KCCK..KKKK',
        'KWWK..KCCK..KWWK',
        'KWWK..KCCK..KWWK',
        'KKKK..KCCK..KKKK',
        '..KK..KCCK..KK..',
        '..KWK..KK..KWK..',
        '...KWK.WW.KWK...',
        '....KKKWWKKK....',
        '......KWWK......',
        '......KKKK......',
      ]}
    />
  );
}

export function IconAlert(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="alert"
      {...props}
      palette={{
        K: INK,
        Y: '#ffd24d',
        A: '#f59e0b',
        D: '#b97510',
      }}
      rows={[
        '.......KK.......',
        '......KYYK......',
        '.....KYYYYK.....',
        '.....KYYYYK.....',
        '....KYYKKYYK....',
        '....KYYKKYYK....',
        '...KYYYKKYYAK...',
        '...KYYYKKYYAK...',
        '..KYYYYKKYYYAK..',
        '..KYYYYYYYYYAK..',
        '.KYYYYYKKYYYYAK.',
        '.KYYYYYKKYYYYAK.',
        '.KAAAAAAAAAAAAK.',
        'KDDDDDDDDDDDDDDK',
        'KKKKKKKKKKKKKKKK',
        '................',
      ]}
    />
  );
}

export function IconPackage(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="package"
      {...props}
      palette={{
        K: INK,
        L: '#e6b882',
        M: '#c58f58',
        D: '#8a5e36',
        T: '#fef3c7',
      }}
      rows={[
        '......KKKK......',
        '....KKLLLLKK....',
        '..KKLLLTTLLLKK..',
        '.KLLLLTTTTLLLLK.',
        '.KMMLLTTTTLLDDK.',
        '.KMMMMMTTDDDDDK.',
        '.KMMMMMDDMDDDDK.',
        '.KMMMMMTTDDDDDK.',
        '.KMMMMMTTDDDDDK.',
        '.KMMMMMDDMDDDDK.',
        '.KMMMMMTTDDDDDK.',
        '..KKMMMTTDDDKK..',
        '....KKMTTDKK....',
        '......KKKK......',
        '................',
        '................',
      ]}
    />
  );
}

export function IconShield(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="shield"
      {...props}
      palette={{
        K: INK,
        C: '#38bdf8',
        B: '#0284c7',
        D: '#075985',
        W: '#f8fafc',
        G: '#4ade80',
      }}
      rows={[
        '......KKKK......',
        '..KKKKCCCCKKKK..',
        '.KCCCCCCCCCCCCK.',
        '.KCCCCBBBBBBBBK.',
        '.KCCCBBBBBWBBBK.',
        '.KCCBBBBBWGBBBK.',
        '.KCCBBWBGGBBBBK.',
        '.KCCBBWGGGBBBDK.',
        '..KCCBBGGBBBDDK.',
        '..KCCBBBBBBDDK..',
        '...KCCBBBBDDK...',
        '....KCCBBDDK....',
        '.....KCCDDK.....',
        '......KDDK......',
        '.......KK.......',
        '................',
      ]}
    />
  );
}

export function IconEra(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="era"
      {...props}
      palette={{
        K: INK,
        H: '#fff2a6',
        Y: '#ffd24d',
        A: '#f2aa24',
        D: '#b97510',
      }}
      rows={[
        '......KKKK......',
        '....KKHHHHKK....',
        '..KKHHYYYYYYKK..',
        '.KHHYYYYYYYYAAK.',
        '.KYYYYYYYYYYAAK.',
        '.KYYAAAAYYYYAAK.',
        '.KYYAAYYYYYYAAK.',
        '.KYYYYYYAAAAADK.',
        '.KYYAAAAYYYYADK.',
        '.KYYAAAAAAYYADK.',
        '.KYYYYYYYYYYADK.',
        '.KAAAAAAAAADDDK.',
        '..KKDDDDDDDDKK..',
        '....KKDDDDKK....',
        '......KKKK......',
        '................',
      ]}
    />
  );
}

export function IconProfile(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="profile"
      {...props}
      palette={{
        K: INK,
        S: '#f1c27d',
        H: '#6b4423',
        C: '#38bdf8',
        B: '#0284c7',
      }}
      rows={[
        '.....KKKKKK.....',
        '....KHHHHHHK....',
        '....KHSSSSHK....',
        '....KSSSSSSK....',
        '....KSKSSKSK....',
        '....KSSSSSSK....',
        '.....KKKKKK.....',
        '...KKCCCCCCKK...',
        '..KCCCCCCCCBBK..',
        '..KCCCCCCCCBBK..',
        '..KCCCCBBBBBBK..',
        '..KBBBBBBBBBBK..',
        '...KKKKKKKKKK...',
        '................',
        '................',
        '................',
      ]}
    />
  );
}

export function IconGear(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="gear"
      {...props}
      palette={{
        K: INK,
        L: '#cbd5e1',
        M: '#8ba1b7',
        D: '#4c6278',
        S: '#1c2e41',
      }}
      rows={[
        '......KKKK......',
        '......KLLK......',
        '..KK.KLLLLK.KK..',
        '.KLLKKLLLLKKMLK.',
        '.KLLLLMMMMMMMDK.',
        '..KLLMMKKMMMDK..',
        'KKKLLMKSKMMMDKKK',
        'KLLLLMKSSKMMMDDK',
        'KMMMMMKSSKMMMDDK',
        'KKKMMMKSKMMMDDKK',
        '..KMMMMKKMMMDDK.',
        '.KMMDDDDDDDDDDK.',
        '.KDDKKDDDDKKDDK.',
        '..KK.KDDDDK.KK..',
        '......KDDK......',
        '......KKKK......',
      ]}
    />
  );
}

export function IconSpeed(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="speed"
      {...props}
      palette={{
        K: INK,
        G: '#4ade80',
        L: '#86efac',
        D: '#15803d',
      }}
      rows={[
        '................',
        '................',
        '.KK.....KK......',
        '.KLK....KLK.....',
        '.KLLK...KLLK....',
        '.KGGGK..KGGGK...',
        '.KGGGGK.KGGGGK..',
        '.KGGGGKKKGGGGK..',
        '.KGGGGDK.KGGGDK.',
        '.KGGGDK..KGGDK..',
        '.KGGDK...KGDK...',
        '.KGDK....KDK....',
        '.KKK.....KK.....',
        '................',
        '................',
        '................',
      ]}
    />
  );
}

export function IconPause(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="pause"
      {...props}
      palette={{
        K: INK,
        W: '#f8fafc',
        L: '#bae6fd',
        D: '#698eb2',
      }}
      rows={[
        '................',
        '................',
        '...KKKK..KKKK...',
        '...KWWK..KWWK...',
        '...KWLK..KWLK...',
        '...KWLK..KWLK...',
        '...KWLK..KWLK...',
        '...KWLK..KWLK...',
        '...KWLK..KWLK...',
        '...KWLK..KWLK...',
        '...KWLK..KWLK...',
        '...KDDK..KDDK...',
        '...KKKK..KKKK...',
        '................',
        '................',
        '................',
      ]}
    />
  );
}

export function IconPlay(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="play"
      {...props}
      palette={{
        K: INK,
        G: '#4ade80',
        L: '#bbf7d0',
        D: '#15803d',
      }}
      rows={[
        '................',
        '...KK...........',
        '...KLKK.........',
        '...KLLLKK.......',
        '...KGGGGGKK.....',
        '...KGGGGGGGKK...',
        '...KGGGGGGGGGKK.',
        '...KGGGGGGGGGKK.',
        '...KGGGGGGGDDK..',
        '...KGGGGGDDK....',
        '...KGGGDDK......',
        '...KGDDK........',
        '...KDK..........',
        '...KK...........',
        '................',
        '................',
      ]}
    />
  );
}

export function IconClipboard(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="clipboard"
      {...props}
      palette={{
        K: INK,
        B: '#c58f58',
        D: '#8a5e36',
        W: '#f8fafc',
        G: '#22c55e',
        L: '#94a3b8',
        S: '#cbd5e1',
      }}
      rows={[
        '.....KKKKKK.....',
        '..KKKSSSSSSKKK..',
        '.KBBKSLMMMLKBK..',
        '.KBBKKKKKKKKBK..',
        '.KBKWWWWWWWWKBK.',
        '.KBKWGGWLLLLKBK.',
        '.KBKWWWWWWWWKBK.',
        '.KBKWGGWLLLLKBK.',
        '.KBKWWWWWWWWKBK.',
        '.KBKWLLWLLLLKBK.',
        '.KBKWWWWWWWWKBK.',
        '.KBKWLLWLLLLKBK.',
        '.KDKWWWWWWWWKDK.',
        '.KDDKKKKKKKKDDK.',
        '..KKKKKKKKKKKK..',
        '................',
      ]}
    />
  );
}

export function IconNetwork(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="network"
      {...props}
      palette={{
        K: INK,
        C: '#38bdf8',
        G: '#4ade80',
        S: '#cbd5e1',
      }}
      rows={[
        '.....KKKKKK.....',
        '.....KCCCCK.....',
        '.....KCCCCK.....',
        '.....KKKKKK.....',
        '.......KK.......',
        '.......KSK......',
        '...KKKKKKKKKK...',
        '...KS......SK...',
        '.KKKKKK..KKKKKK.',
        '.KGGGGK..KGGGGK.',
        '.KGGGGK..KGGGGK.',
        '.KKKKKK..KKKKKK.',
        '................',
        '................',
        '................',
        '................',
      ]}
    />
  );
}

export function IconCooling(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="cooling"
      {...props}
      palette={{
        K: INK,
        C: '#38bdf8',
        L: '#bae6fd',
        W: '#f0f9ff',
      }}
      rows={[
        '.......KK.......',
        '......KWWK......',
        '..K..KCLCLK..K..',
        '.KCK..KCCK..KCK.',
        '..KCK.KCCK.KCK..',
        '...KCKKLLKKCK...',
        'KKK.KKLWWLKK.KKK',
        'KWWCCCLWWLCCCWWK',
        'KLLCCCLWWLCCCLLK',
        'KKK.KKLWWLKK.KKK',
        '...KCKKLLKKCK...',
        '..KCK.KCCK.KCK..',
        '.KCK..KCCK..KCK.',
        '..K..KCLCLK..K..',
        '......KLLK......',
        '.......KK.......',
      ]}
    />
  );
}

export function IconCharts(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="charts"
      {...props}
      palette={{
        K: INK,
        G: '#4ade80',
        C: '#38bdf8',
        A: '#fbbf24',
        S: '#cbd5e1',
      }}
      rows={[
        '..........KKKK..',
        '..........KAAK..',
        '..........KAAK..',
        '..........KAAK..',
        '......KKKKKAAK..',
        '......KCCCKAAK..',
        '......KCCCKAAK..',
        '..KKKKKCCCKAAK..',
        '..KGGGKCCCKAAK..',
        '..KGGGKCCCKAAK..',
        '..KGGGKCCCKAAK..',
        '.KKKKKKKKKKKKKK.',
        '.KSSSSSSSSSSSSK.',
        '.KKKKKKKKKKKKKK.',
        '................',
        '................',
      ]}
    />
  );
}

export function IconLeaf(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="leaf"
      {...props}
      palette={{
        K: INK,
        L: '#86efac',
        G: '#22c55e',
        D: '#15803d',
      }}
      rows={[
        '..........KKKKK.',
        '.......KKKLLLLK.',
        '.....KKLLLLGGGK.',
        '....KLLLGGGLGGK.',
        '...KLLGGGGLLGGK.',
        '..KLLGGGGLLGGDK.',
        '..KGGGGGLLGGDDK.',
        '..KGGGGLLGGDDK..',
        '..KGGGLLGGDDK...',
        '...KGGLLGDDK....',
        '...KGLGDDDK.....',
        '..KKGDKKKK......',
        '.KGK............',
        '.KK.............',
        '................',
        '................',
      ]}
    />
  );
}

export function IconAutomation(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="automation"
      {...props}
      palette={{
        K: INK,
        C: '#38bdf8',
        G: '#4ade80',
        S: '#cbd5e1',
        A: '#fbbf24',
      }}
      rows={[
        '.KKKKKK.........',
        '.KCCCCK.........',
        '.KCCCCKKKKK.....',
        '.KKKKKKSSSKK....',
        '..........KSK...',
        '..........KSK...',
        '..........KAK...',
        '.........KAAAK..',
        '..........KAK...',
        '.........KKKKKK.',
        '.........KGGGGK.',
        '.........KGGGGK.',
        '.........KKKKKK.',
        '................',
        '................',
        '................',
      ]}
    />
  );
}

export function IconCrew(props: DevOpsIconProps) {
  return (
    <PixelSvg
      name="crew"
      {...props}
      palette={{
        K: INK,
        S: '#f1c27d',
        H: '#4b2e19',
        A: '#6b4423',
        C: '#38bdf8',
        G: '#4ade80',
        R: '#f87171',
      }}
      rows={[
        '......KKKK......',
        '.KKK.KHHHHK.KKK.',
        'KAAAKKSSSSKKAAAK',
        'KSSSKKSSSSKKSSSK',
        'KSSSK.KKKK.KSSSK',
        '.KKKKKCCCCKKKKK.',
        'KGGGGKCCCCKRRRRK',
        'KGGGGKCCCCKRRRRK',
        'KGGGGKCCCCKRRRRK',
        'KGGGGKCCCCKRRRRK',
        'KKKKKKCCCCKKKKKK',
        '......KKKK......',
        '................',
        '................',
        '................',
        '................',
      ]}
    />
  );
}
