{
  "taskLabel": "<task number and short title>",
  "subject": "{{subject}}",
  "totalScore": <number>,
  "maxScore": <number>,
  "confidence": "High" | "Medium" | "Low",
  "confidenceNotes": "<why; mention preliminary HVP or unreadable parts>",
  "tasks": [
    {
      "taskId": "<task number, e.g. 2.1>",
      "taskTitle": "<short title>",
      "score": <number>,
      "maxScore": <number>,
      "skills": [{ "skill": "<canonical key>", "performance": "strong" | "adequate" | "weak" }],
      "criteriaChecklist": [
        { "criterion": "<HVP criterion>", "pointsAllocated": <number>, "pointsEarned": <number>, "status": "passed" | "partial" | "missed", "feedback": "<what the answer did or lacked>" }
      ],
      "whatIsCorrect": "<what the answer got right>",
      "pointsLostExplanation": "<each deduction and its reason, or that full marks were earned>",
      "errorClassification": "<None | calculation_error | conceptual_error | notation_error | missing_justification | incomplete | precision_error | units_error>",
      "correctApproach": "<the HVP solution path in brief>",
      "alternativePaths": "<other accepted methods, if any>"
    }
  ]
}
