import 'dotenv/config';
import http from 'http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-4-hydrogen';

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// In-memory mission sync store (augments client localStorage & Firebase-ready adapter)
let serverMissionSnapshot: Record<string, unknown> | null = null;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    const geminiConfigured = Boolean(getGeminiClient());
    res.json({
      status: 'ok',
      geminiConfigured,
      mapsConfigured: Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY),
      firebaseConfigured: Boolean(process.env.VITE_FIREBASE_API_KEY && process.env.VITE_FIREBASE_PROJECT_ID),
      model: MODEL_NAME,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/mission/state', (_req, res) => {
    res.json({
      synced: Boolean(serverMissionSnapshot),
      snapshot: serverMissionSnapshot,
    });
  });

  app.post('/api/mission/state', (req, res) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Invalid mission payload' });
      return;
    }
    const serverSyncedAt = new Date().toISOString();
    serverMissionSnapshot = {
      ...req.body,
      serverSyncedAt,
    };
    res.json({
      ok: true,
      serverSyncedAt,
    });
  });

  app.post('/api/vision/analyze', async (req, res) => {
    const { imageBase64, mimeType, filename } = req.body ?? {};
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'imageBase64 is required' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        mode: 'offline-edge',
        error: 'Gemini API key is not configured on the server; running in Offline Edge Mode.',
      });
      return;
    }

    try {
      const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
      const prompt = `You are AegisGeo AI, an ISRO DMSP aerial and field disaster vision analyst.
Analyze this disaster/flood image (${filename || 'field_capture.jpg'}) and detect visible objects belonging strictly to these classes:
- person (stranded civilians, responders, people on rooftops/vehicles/roads)
- vehicle (cars, buses, boats, auto-rickshaws, trucks)
- building_damaged (damaged roofs, collapsed walls, inundated structures)
- building_intact (structurally intact buildings or dry staging rooftops)
- flooded_road (submerged streets, flooded intersections, or overtopped bridges)

Return 3 to 8 accurate detections with normalized bounding boxes [x, y, w, h] where each value is between 0.0 and 1.0 (x=left, y=top, w=width, h=height). Keep descriptions concise and grounded strictly in the image.`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: typeof mimeType === 'string' ? mimeType : 'image/jpeg',
                data: cleanBase64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              sceneSummary: {
                type: Type.STRING,
                description: 'Concise 1-2 sentence operational assessment of the uploaded scene.',
              },
              inundationEstimatePct: {
                type: Type.NUMBER,
                description: 'Estimated percentage (0-100) of visible ground covered by floodwater.',
              },
              detections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    className: {
                      type: Type.STRING,
                      description: 'One of: person, vehicle, building_damaged, building_intact, flooded_road',
                    },
                    label: {
                      type: Type.STRING,
                      description: 'Short factual label for the detected object.',
                    },
                    confidence: {
                      type: Type.NUMBER,
                      description: 'Confidence score between 0.50 and 0.99.',
                    },
                    damageLevel: {
                      type: Type.STRING,
                      description: 'One of: none, moderate, severe, critical',
                    },
                    countEstimate: {
                      type: Type.INTEGER,
                      description: 'Estimated number of people or units inside this box (default 1).',
                    },
                    x: { type: Type.NUMBER, description: 'Left normalized coordinate 0..1' },
                    y: { type: Type.NUMBER, description: 'Top normalized coordinate 0..1' },
                    w: { type: Type.NUMBER, description: 'Normalized width 0.03..1' },
                    h: { type: Type.NUMBER, description: 'Normalized height 0.03..1' },
                  },
                  required: ['className', 'label', 'confidence', 'damageLevel', 'x', 'y', 'w', 'h'],
                },
              },
            },
            required: ['sceneSummary', 'inundationEstimatePct', 'detections'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      res.json({
        mode: 'live-gemini',
        modelUsed: MODEL_NAME,
        ...parsed,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini Vision request failed';
      res.status(502).json({
        mode: 'offline-edge',
        error: message,
      });
    }
  });

  app.post('/api/agents/assess', async (req, res) => {
    const { scenarioPrompt, sectors, roads, facilities, resources, detectionCount } = req.body ?? {};
    if (!scenarioPrompt || typeof scenarioPrompt !== 'string') {
      res.status(400).json({ error: 'scenarioPrompt is required' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        mode: 'offline-edge',
        error: 'Gemini API key not configured; use deterministic edge engine.',
      });
      return;
    }

    try {
      const prompt = `You are the Google ADK 4-Agent Orchestrator for AegisGeo AI (ISRO DMSP Chennai Adyar Basin Flash Flood).
Given this live operational context:
- Active Scenario / What-If Directive: "${scenarioPrompt}"
- Total Georeferenced Detections: ${detectionCount ?? 14}
- Sectors JSON: ${JSON.stringify(sectors)}
- Roads JSON: ${JSON.stringify(roads)}
- Critical Facilities JSON: ${JSON.stringify(facilities)}
- Available NDRF Resources JSON: ${JSON.stringify(resources)}

Execute the 4 agents strictly in sequence:
1. perception: Perception & Damage Analyst (aggregates SAR + UAV detections by sector)
2. spatial: Spatial & Accessibility Reasoning (evaluates road submergence, hospital distances, flags boat/airlift-only sectors)
3. triage: Triage & Prioritization Agent (ranks ALL sectors using exact formula: Priority Score = 0.40(Stranded People normalized to 40=100) + 0.25(Damage Severity 0-100) + 0.20(Isolation/Road Blockage 0-100) + 0.15(Population/Facility Proximity 0-100))
4. deployment: Resource Deployment Planner (assigns available NDRF Rescue Boats, ALS Ambulances, Medical Drones, Relief Trucks with ETAs and concise justifications)

Respond ONLY with valid JSON matching the schema. Do not exceed available resource counts.`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: { type: Type.STRING },
              affectedRoadIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              traces: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    agentId: { type: Type.STRING },
                    agentName: { type: Type.STRING },
                    role: { type: Type.STRING },
                    latencyMs: { type: Type.INTEGER },
                    summary: { type: Type.STRING },
                    details: { type: Type.ARRAY, items: { type: Type.STRING } },
                    toolCalls: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          tool: { type: Type.STRING },
                          args: { type: Type.STRING },
                          resultSummary: { type: Type.STRING },
                        },
                        required: ['tool', 'args', 'resultSummary'],
                      },
                    },
                  },
                  required: ['agentId', 'agentName', 'role', 'latencyMs', 'summary', 'details', 'toolCalls'],
                },
              },
              rankings: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    sectorId: { type: Type.STRING },
                    sectorName: { type: Type.STRING },
                    totalScore: { type: Type.NUMBER },
                    strandedComponent: { type: Type.NUMBER },
                    damageComponent: { type: Type.NUMBER },
                    isolationComponent: { type: Type.NUMBER },
                    proximityComponent: { type: Type.NUMBER },
                    strandedPeople: { type: Type.INTEGER },
                    damageSeverityPct: { type: Type.NUMBER },
                    isolationPct: { type: Type.NUMBER },
                    accessMode: { type: Type.STRING },
                    tier: { type: Type.STRING },
                  },
                  required: [
                    'sectorId',
                    'sectorName',
                    'totalScore',
                    'strandedComponent',
                    'damageComponent',
                    'isolationComponent',
                    'proximityComponent',
                    'strandedPeople',
                    'damageSeverityPct',
                    'isolationPct',
                    'accessMode',
                    'tier',
                  ],
                },
              },
              dispatches: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    sectorId: { type: Type.STRING },
                    sectorName: { type: Type.STRING },
                    assetType: { type: Type.STRING },
                    assetLabel: { type: Type.STRING },
                    unitsAssigned: { type: Type.INTEGER },
                    etaMinutes: { type: Type.INTEGER },
                    routeSummary: { type: Type.STRING },
                    justification: { type: Type.STRING },
                    status: { type: Type.STRING },
                  },
                  required: [
                    'id',
                    'sectorId',
                    'sectorName',
                    'assetType',
                    'assetLabel',
                    'unitsAssigned',
                    'etaMinutes',
                    'routeSummary',
                    'justification',
                    'status',
                  ],
                },
              },
            },
            required: ['executiveSummary', 'traces', 'rankings', 'dispatches'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        runId: `ADK-LIVE-${Date.now().toString(36).toUpperCase()}`,
        timestamp: new Date().toISOString(),
        scenarioPrompt,
        mode: 'live-gemini',
        modelUsed: MODEL_NAME,
        ...parsed,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini ADK assessment failed';
      res.status(502).json({
        mode: 'offline-edge',
        error: message,
      });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AegisGeo AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
