// services/ai/grokClient.js
// Extracted verbatim from App.jsx (refactor Phase 2). I/O lives here, not in components.

// Grok AI Fetch Function
export const fetchGrokInsight = async (promptText) => {
  try {
    const response = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
       'Authorization': `Bearer ${import.meta.env.VITE_GROK_API_KEY}`
      },
      body: JSON.stringify({
        messages: [
          { role: "system", content: "You are Grok, an advanced AI clinical assistant helping a doctor." },
          { role: "user", content: promptText }
        ],
        model: "grok-beta",
        temperature: 0.3
      })
    });
    const suggestNegHistoryAndTests = async (complaint, symptoms) => {
      const prompt = `Complaint: ${complaint}, Symptoms: ${symptoms}. Return JSON: {"negativeHistory": [...], "investigations": [...]}`;
      const result = await fetchGrokInsight(prompt);
      // parse result, setNegHistorySuggestions(...), setInvestigationSuggestions(...)
    };

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    return data.choices[0].message.content; // આ તમને Grok નો જવાબ આપશે

  } catch (error) {
    console.error("Grok API Error:", error);
    return "Error fetching data from Grok AI.";
  }
};
