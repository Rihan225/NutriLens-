import { useEffect, useRef, useState } from 'react';

const initialDetails = { age: '', height: '', weight: '', goal: '' };
const analysisStages = [
  'Image uploaded successfully',
  'Identifying food and ingredients',
  'Estimating calories and protein',
  'Preparing nutrition report',
];

function App() {
  const [details, setDetails] = useState(initialDetails);
  const [image, setImage] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [analysis, setAnalysis] = useState(null);
  const [error, setError] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStage, setAnalysisStage] = useState(-1);
  const analysisInFlight = useRef(false);

  useEffect(() => {
    if (!isAnalyzing || analysisStage < 0 || analysisStage >= analysisStages.length - 1) return undefined;
    const timeout = window.setTimeout(() => setAnalysisStage((stage) => stage + 1), 1800);
    return () => window.clearTimeout(timeout);
  }, [isAnalyzing, analysisStage]);

  useEffect(() => {
    if (!image) {
      setPreviewUrl('');
      return undefined;
    }

    const url = URL.createObjectURL(image);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  function updateDetail(event) {
    const { name, value } = event.target;
    setDetails((current) => ({ ...current, [name]: value }));
    setAnalysis(null);
    setError('');
  }

  function chooseImage(event) {
    setImage(event.target.files?.[0] ?? null);
    setAnalysis(null);
    setError('');
  }

  async function analyzeMeal(event) {
    event.preventDefault();
    if (!image || analysisInFlight.current) return;

    analysisInFlight.current = true;
    setIsAnalyzing(true);
    setAnalysisStage(0);
    setAnalysis(null);
    setError('');

    const formData = new FormData();
    formData.append('image', image);
    Object.entries(details).forEach(([key, value]) => formData.append(key, value));

    try {
      const response = await fetch('/api/analyze', { method: 'POST', body: formData });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Meal analysis failed. Please try again.');
      setAnalysis(result);
    } catch (requestError) {
      setError(requestError.message || 'Unable to analyze this meal. Please try again.');
    } finally {
      analysisInFlight.current = false;
      setIsAnalyzing(false);
      setAnalysisStage(-1);
    }
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="NutriLens home">
          <span className="brand-mark" aria-hidden="true">N</span>
          <span>NutriLens</span>
        </a>
        <span className="topbar-note">A simple meal check</span>
      </header>

      <section className="intro" id="top">
        <p className="eyebrow">YOUR FOOD, IN FOCUS</p>
        <h1>Make your next meal<br /><span>count.</span></h1>
        <p className="intro-copy">Add a few details, upload a meal, and get a quick nutrition estimate for your goal.</p>
      </section>

      <form className="meal-form" onSubmit={analyzeMeal}>
        <section className="card details-card" aria-labelledby="details-heading">
          <div className="section-heading">
            <span className="step-number">01</span>
            <div>
              <h2 id="details-heading">Your details</h2>
              <p>Just the basics to personalize your meal rating.</p>
            </div>
          </div>

          <div className="field-grid">
            <label className="field">
              <span>Age</span>
              <div className="input-with-unit"><input name="age" type="number" min="1" max="120" placeholder="e.g. 28" value={details.age} onChange={updateDetail} required /><span>years</span></div>
            </label>
            <label className="field">
              <span>Height</span>
              <div className="input-with-unit"><input name="height" type="number" min="1" max="300" placeholder="e.g. 175" value={details.height} onChange={updateDetail} required /><span>cm</span></div>
            </label>
            <label className="field">
              <span>Weight</span>
              <div className="input-with-unit"><input name="weight" type="number" min="1" max="500" placeholder="e.g. 72" value={details.weight} onChange={updateDetail} required /><span>kg</span></div>
            </label>
            <label className="field">
              <span>Fitness goal</span>
              <select name="goal" value={details.goal} onChange={updateDetail} required>
                <option value="" disabled>Select your goal</option>
                <option>Muscle Gain</option>
                <option>Fat Loss</option>
                <option>Maintenance</option>
              </select>
            </label>
          </div>
        </section>

        <section className="card upload-card" aria-labelledby="upload-heading">
          <div className="section-heading">
            <span className="step-number">02</span>
            <div>
              <h2 id="upload-heading">Your meal</h2>
              <p>Choose a clear photo of what you're eating.</p>
            </div>
          </div>

          <label className={`upload-area${previewUrl ? ' has-image' : ''}`} htmlFor="meal-image">
            {previewUrl ? (
              <>
                <img className="image-preview" src={previewUrl} alt="Preview of the meal you selected" />
                <span className="upload-overlay">Choose a different photo</span>
              </>
            ) : (
              <span className="upload-prompt">
                <span className="upload-icon" aria-hidden="true">+</span>
                <strong>Click to upload a meal photo</strong>
                <span>JPG, PNG or WEBP</span>
              </span>
            )}
            <input id="meal-image" type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseImage} required disabled={isAnalyzing} />
          </label>
          {image && <p className="file-name">Selected: {image.name}</p>}
        </section>

        <button className="analyze-button" type="submit" disabled={isAnalyzing}>
          {isAnalyzing ? 'Analyzing meal...' : 'Analyze Meal'} <span aria-hidden="true">→</span>
        </button>
      </form>

      {isAnalyzing && (
        <section className="card analysis-loading" role="status" aria-live="polite" aria-labelledby="analysis-loading-heading">
          <div className="loading-intro">
            <span className="loading-orbit" aria-hidden="true"><span /></span>
            <div>
              <h2 id="analysis-loading-heading">Analyzing your meal</h2>
              <p>This can take a few moments. We’re looking at the food in your photo.</p>
            </div>
          </div>
          <ol className="analysis-stages">
            {analysisStages.map((stage, index) => (
              <li key={stage} className={index < analysisStage ? 'is-complete' : index === analysisStage ? 'is-current' : ''}>
                <span className="stage-marker" aria-hidden="true">{index < analysisStage ? '✓' : ''}</span>
                <span>{stage}</span>
                {index === analysisStage && <span className="stage-state">In progress</span>}
              </li>
            ))}
          </ol>
        </section>
      )}

      {error && <p className="analysis-error" role="alert">{error}</p>}

      {analysis && (
        <section className="card results-card" aria-live="polite" aria-labelledby="results-heading">
          <div className="results-topline">
            <div className="section-heading">
              <span className="step-number">03</span>
              <div>
                <p className="sample-label">AI ANALYSIS · ESTIMATES</p>
                <h2 id="results-heading">{analysis.foodDescription}</h2>
                <p className="sample-label">{analysis.foodCategory}</p>
              </div>
            </div>
            <div className="rating"><strong>{analysis.rating}</strong><span>/ 10</span></div>
          </div>
          <div className="nutrition-grid">
            <div className="nutrition-item calories"><span>Calories · est.</span><strong>{analysis.calories}</strong><small>kcal</small></div>
            <div className="nutrition-item"><span>Protein · est.</span><strong>{analysis.protein}<small>g</small></strong></div>
            <div className="nutrition-item"><span>Carbs · est.</span><strong>{analysis.carbohydrates}<small>g</small></strong></div>
            <div className="nutrition-item"><span>Fat · est.</span><strong>{analysis.fat}<small>g</small></strong></div>
          </div>
          <div className="rating-note"><span className="note-dot" aria-hidden="true" /><p>{analysis.explanation}</p></div>
          <p className="mock-disclaimer">Approximate image-based estimates. Portions, ingredients, and cooking methods may be uncertain.</p>
        </section>
      )}

      <footer>NutriLens <span>·</span> Simple estimates for everyday progress</footer>
    </main>
  );
}

export default App;
