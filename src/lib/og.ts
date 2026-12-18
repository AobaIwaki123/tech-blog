import fs from 'node:fs';
import path from 'node:path';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';

const FONT_PATH = path.resolve(process.cwd(), 'src/assets/fonts/BIZUDPGothic-Bold.ttf');
let cachedFont: Buffer | null = null;

function getFontData(): Buffer {
  if (!cachedFont) {
    cachedFont = fs.readFileSync(FONT_PATH);
  }
  return cachedFont;
}

function pickTitleFontSize(title: string): number {
  const len = title.length;
  if (len <= 20) return 56;
  if (len <= 34) return 48;
  if (len <= 50) return 42;
  return 36;
}

export async function renderOgImage(title: string, subtitle?: string): Promise<Uint8Array> {
  const fontData = getFontData();
  const titleFontSize = pickTitleFontSize(title);

  const svg = await satori(
    {
      type: 'div',
      props: {
        style: {
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#0a0c10',
          fontFamily: 'BIZ UDPGothic',
          color: '#e6edf3',
        },
        children: [
          {
            type: 'div',
            props: {
              style: {
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                width: '1112px',
                height: '542px',
                backgroundColor: '#10141b',
                border: '2px solid #212836',
                borderTop: '6px solid #38bdf8',
                borderRadius: '6px',
                padding: '44px 52px',
              },
              children: [
                // Header strip
                {
                  type: 'div',
                  props: {
                    style: {
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      width: '100%',
                    },
                    children: [
                      {
                        type: 'div',
                        props: {
                          style: {
                            display: 'flex',
                            alignItems: 'center',
                            gap: '14px',
                          },
                          children: [
                            {
                              type: 'div',
                              props: {
                                style: {
                                  width: '12px',
                                  height: '12px',
                                  borderRadius: '9999px',
                                  backgroundColor: '#34d399',
                                },
                              },
                            },
                            {
                              type: 'div',
                              props: {
                                style: {
                                  fontSize: '22px',
                                  color: '#8b949e',
                                  letterSpacing: '0.08em',
                                },
                                children: 'AOOBA // TECH NOTES',
                              },
                            },
                          ],
                        },
                      },
                      {
                        type: 'div',
                        props: {
                          style: {
                            fontSize: '18px',
                            color: '#38bdf8',
                            border: '1px solid #323d52',
                            borderRadius: '4px',
                            padding: '6px 14px',
                            letterSpacing: '0.06em',
                          },
                          children: 'SYS // OGP',
                        },
                      },
                    ],
                  },
                },
                // Main title area
                {
                  type: 'div',
                  props: {
                    style: {
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      gap: '20px',
                      flexGrow: 1,
                      paddingTop: '16px',
                      paddingBottom: '16px',
                    },
                    children: [
                      {
                        type: 'div',
                        props: {
                          style: {
                            fontSize: `${titleFontSize}px`,
                            lineHeight: 1.38,
                            color: '#e6edf3',
                            wordBreak: 'break-word',
                          },
                          children: title,
                        },
                      },
                      ...(subtitle
                        ? [
                            {
                              type: 'div',
                              props: {
                                style: {
                                  fontSize: '24px',
                                  lineHeight: 1.5,
                                  color: '#8b949e',
                                },
                                children: subtitle,
                              },
                            },
                          ]
                        : []),
                    ],
                  },
                },
                // Footer strip
                {
                  type: 'div',
                  props: {
                    style: {
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      width: '100%',
                      borderTop: '1px solid #212836',
                      paddingTop: '22px',
                      fontSize: '20px',
                      color: '#64748b',
                      letterSpacing: '0.06em',
                    },
                    children: [
                      {
                        type: 'div',
                        props: {
                          children: 'ENGINEERING NOTES & ARCHITECTURE LOG',
                        },
                      },
                      {
                        type: 'div',
                        props: {
                          style: {
                            color: '#8b949e',
                          },
                          children: 'BLOG.AOOBA.NET',
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      width: 1200,
      height: 630,
      fonts: [
        {
          name: 'BIZ UDPGothic',
          data: fontData,
          weight: 700,
          style: 'normal',
        },
      ],
    },
  );

  const resvg = new Resvg(svg, {
    fitTo: {
      mode: 'width',
      value: 1200,
    },
  });
  return resvg.render().asPng();
}
