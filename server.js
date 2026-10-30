import dotenv from 'dotenv';
import express from 'express';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import { makeExplanation, scoreNutrition, validateNutrition, validateProfile } from './nutrition.js';

const app = express();
const projectRoot = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: '.env.local' });
const supportedTypes = ['image/jpeg', 'image/png', 'image/webp'];
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_request, file, callback) => {
    const supported = supportedTypes.includes(file.mimetype);
    callback(supported ? null : new Error('Please upload a JPG, PNG, or WEBP image.'), supported);
  },
});

const modelName = 'gemini-3.5-flash-lite';
const responseSchema = {
  type: Type.OBJECT,
  properties: {
    foodDescription: { type: Type.STRING, description: 'Name and brief description of visible food and apparent portion.' },
    foodCategory: { type: Type.STRING, enum: ['individual food', 'snack', 'complete meal'] },
    calories: { type: Type.NUMBER, description: 'Estimated calories for visible serving, kcal.' },
    protein: { type: Type.NUMBER, description: 'Estimated protein, grams.' },
    carbohydrates: { type: Type.NUMBER, description: 'Estimated carbohydrates, grams.' },
    fat: { type: Type.NUMBER, description: 'Estimated fat, grams.' },
  },
  required: ['foodDescription', 'foodCategory', 'calories', 'protein', 'carbohydrates', 'fat'],
};

app.post('/api/analyze', upload.single('image'), async (request, response) => {
  if (!process.env.GEMINI_API_KEY) return response.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
  if (!request.file) return response.status(400).json({ error: 'Please upload a food image.' });
  let profile;
  try { profile = validateProfile(request.body); }
  catch (error) { return response.status(400).json({ error: error.message }); }

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const prompt = `Analyze only the visible food. Identify it, describe the apparent serving, estimate total calories (kcal), protein (g), carbohydrates (g), and fat (g), and classify the image as exactly one of: individual food, snack, complete meal. Use visible context: one standalone food is individual food, a small eating occasion is snack, and a combination/serving presented as a meal is complete meal. Do not score or explain suitability. Estimate plausible values from typical portions; do not claim exact weights. Account for uncertainty in portion size, ingredients, and cooking method. Keep estimates internally consistent and return only requested structured fields.`;
    const result = await ai.models.generateContent({
      model: modelName,
      contents: [
        { inlineData: { mimeType: request.file.mimetype, data: request.file.buffer.toString('base64') } },
        { text: prompt },
      ],
      config: { responseMimeType: 'application/json', responseSchema, temperature: 0 },
    });
    const food = validateNutrition(JSON.parse(result.text));
    const rating = scoreNutrition(food, profile);
    return response.json({ ...food, rating, explanation: makeExplanation(food, profile, rating) });
  } catch (error) {
    console.error('Gemini meal analysis failed:', error.message);
    return response.status(502).json({ error: 'Meal analysis could not be completed. Please try again.' });
  }
});

app.use((error, _request, response, _next) => {
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') return response.status(413).json({ error: 'Please choose an image smaller than 10 MB.' });
  return response.status(400).json({ error: error.message || 'The image could not be uploaded.' });
});

app.use(express.static(path.join(projectRoot, 'dist')));
const port = process.env.PORT || 3001;
app.listen(port, '0.0.0.0', () => console.log(`NutriLens listening on port ${port}`));
