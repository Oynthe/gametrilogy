window.GAME_CONFIG = {
  "game_type": "word_hunt",
  "total_questions": 40,
  "settings": {
    "points_correct_first": 100,
    "points_correct_second": 60,
    "points_correct_third": 30,
    "wrong_gloss_duration_ms": 1500,
    "reveal_highlight_duration_ms": 1500,
    "site_chapter_duration_seconds": 90,
    "final_briefing_duration_seconds": 120,
    "feedback_pulse_ms": 1000
  },
  "paired": {
    "jokers_per_team": 2,
    "joker_confer_pause_seconds": 10,
    "joker_reveal_highlight_ms": 1500
  },
  "briefing": {
    "worked_example_word": "expedition",
    "worked_example_passage": "The expedition set out at dawn. Two members of the expedition carried the field notes; a third member of the expedition led the way along the river. By midday, the expedition had reached the first research site.",
    "worked_example_instruction": "Tap the word ''expedition'' every time you see it.",
    "ready_prompt": "Ready, {team_name}?",
    "persistent_button_label": "Briefing"
  },
  "journalist": {
    "name": "Field Journalist",
    "tone": "warm, adult, non-punitive"
  },
  "vocabulary": {
    "high_priority": [
      "ring a bell",
      "pick and choose",
      "give up",
      "turn into",
      "find out",
      "point out",
      "consider",
      "react"
    ],
    "secondary": [
      "agriculture",
      "hunger",
      "brain food",
      "concentration",
      "recommended",
      "temporary",
      "debate",
      "evidence"
    ],
    "ambient": [
      "billion",
      "challenge",
      "feed",
      "profit",
      "solution",
      "waste",
      "avoid",
      "impact",
      "potential",
      "get up",
      "throw out",
      "mental",
      "physical",
      "participate",
      "statistics",
      "strategy"
    ]
  },
  "glossary": {
    "ring a bell": {
      "en": "to sound familiar",
      "tr": "kulağa tanıdık gelmek"
    },
    "pick and choose": {
      "en": "to be picky",
      "tr": "seçici davranmak"
    },
    "give up": {
      "en": "to stop trying",
      "tr": "pes etmek, vazgeçmek"
    },
    "turn into": {
      "en": "to become something else",
      "tr": "-e dönüşmek"
    },
    "find out": {
      "en": "to learn; to discover",
      "tr": "öğrenmek, keşfetmek"
    },
    "point out": {
      "en": "to show; to mention",
      "tr": "işaret etmek, belirtmek"
    },
    "consider": {
      "en": "to think carefully",
      "tr": "göz önünde bulundurmak, düşünmek"
    },
    "react": {
      "en": "to respond",
      "tr": "tepki vermek"
    },
    "agriculture": {
      "en": "farming",
      "tr": "tarım"
    },
    "hunger": {
      "en": "need for food",
      "tr": "açlık"
    },
    "brain food": {
      "en": "food that helps thinking",
      "tr": "beyin gıdası"
    },
    "concentration": {
      "en": "ability to focus",
      "tr": "konsantrasyon, odaklanma"
    },
    "recommended": {
      "en": "suggested as good",
      "tr": "önerilen, tavsiye edilen"
    },
    "temporary": {
      "en": "not lasting",
      "tr": "geçici"
    },
    "debate": {
      "en": "formal discussion",
      "tr": "tartışma"
    },
    "evidence": {
      "en": "facts; proof",
      "tr": "kanıt, delil"
    },
    "expedition": {
      "en": "organized journey",
      "tr": "keşif gezisi"
    }
  },
  "chapters": [
    {
      "id": "site_1_failing_farm",
      "title": "Site 1 — The Failing Farm",
      "cluster": "agriculture / hunger",
      "intro": "Field notes from the dry fields. Learn the meanings, then find the words in context.",
      "preteach": {
        "heading": "Today''s words - 4 to learn",
        "words": [
          "consider",
          "agriculture",
          "hunger",
          "react"
        ]
      },
      "matching": {
        "stage1_prompt": "Match each word to its meaning.",
        "stage2_prompt": "Pick the right word for each sentence.",
        "stage2_items": [
          {
            "target": "consider",
            "sentence": "Before we decide, we must ___ every option."
          },
          {
            "target": "agriculture",
            "sentence": "Many families in the village work in ___."
          },
          {
            "target": "hunger",
            "sentence": "After the failed harvest, ___ spread quickly."
          },
          {
            "target": "react",
            "sentence": "How did the farmer ___ to the news?"
          }
        ]
      },
      "passages": [
        {
          "id": "s1_p1",
          "text": "We arrived at the failing farm to consider the cause of the crisis. Local agriculture has not produced a harvest in two seasons, and hunger is spreading across nearby villages. The farmer began to react to our questions with quiet tiredness.",
          "targets": [
            {
              "word": "consider",
              "scored": true
            },
            {
              "word": "agriculture",
              "scored": true
            },
            {
              "word": "hunger",
              "scored": true
            },
            {
              "word": "react",
              "scored": true
            }
          ],
          "ambient": []
        },
        {
          "id": "s1_p2",
          "text": "The next morning, we walked the dry fields with the farmer. He showed us land where agriculture had once grown well; now even basic feed for the animals was hard to find. The whole region risks deeper hunger if no solution is found before winter.",
          "targets": [
            {
              "word": "agriculture",
              "scored": true
            },
            {
              "word": "hunger",
              "scored": true
            }
          ],
          "ambient": [
            "feed",
            "solution"
          ]
        }
      ],
      "tail": {
        "variant": "c",
        "items": [
          {
            "id": "s1_t1",
            "target": "consider",
            "meaning_cue": "Which word means *to think carefully*?",
            "passage": "Before planting next year, we will need to consider every option, from new seeds to better water systems. The team must also think about what the villagers want."
          },
          {
            "id": "s1_t2",
            "target": "react",
            "meaning_cue": "Which word means *to respond*?",
            "passage": "When the rain finally came, the village did not react with relief. They had already lost too much to hope. The farmer allowed himself a small, tired smile."
          }
        ]
      }
    },
    {
      "id": "site_2_nutrition_lab",
      "title": "Site 2 — The Nutrition Lab",
      "cluster": "brain food / concentration / recommended / temporary",
      "intro": "Lab notes from the Nutrition Lab. Learn the meanings, then find the words in context.",
      "preteach": {
        "heading": "Today''s words - 4 to learn",
        "words": [
          "brain food",
          "concentration",
          "recommended",
          "temporary"
        ]
      },
      "matching": {
        "stage1_prompt": "Match each word to its meaning.",
        "stage2_prompt": "Pick the right word for each sentence.",
        "stage2_items": [
          {
            "target": "brain food",
            "sentence": "Students ate ___ before the long test."
          },
          {
            "target": "concentration",
            "sentence": "Loud noise can hurt your ___."
          },
          {
            "target": "recommended",
            "sentence": "The clinic ___ smaller meals."
          },
          {
            "target": "temporary",
            "sentence": "This menu is ___ until summer."
          }
        ]
      },
      "passages": [
        {
          "id": "s2_p1",
          "text": "At the Nutrition Lab, the scientists explained that brain food means foods that give energy slowly. It can improve concentration during long study sessions. They recommended small, regular meals instead of heavy ones. A temporary change in diet, they said, may help students get through exam week without getting too tired.",
          "targets": [
            {
              "word": "brain food",
              "scored": true
            },
            {
              "word": "concentration",
              "scored": true
            },
            {
              "word": "recommended",
              "scored": true
            },
            {
              "word": "temporary",
              "scored": true
            }
          ],
          "ambient": []
        },
        {
          "id": "s2_p2",
          "text": "The lab director showed us simple statistics from student tests. Those who ate brain food in the morning held their concentration longer in the afternoon tests. The clinic recommended a low-sugar breakfast strategy, not as a fixed rule, but as a first step students could change later.",
          "targets": [
            {
              "word": "brain food",
              "scored": true
            },
            {
              "word": "concentration",
              "scored": true
            },
            {
              "word": "recommended",
              "scored": true
            }
          ],
          "ambient": [
            "statistics",
            "strategy"
          ]
        }
      ],
      "tail": {
        "variant": "d",
        "items": [
          {
            "id": "s2_t1",
            "target": "temporary",
            "prompt": "Which passage uses *temporary* to mean not lasting?",
            "options": [
              {
                "id": "A",
                "text": "The new menu is only a temporary measure while we test the recipes. By summer, the lab will move to a permanent set of meal plans.",
                "correct": true
              },
              {
                "id": "B",
                "text": "The lab built a temporary research room from strong steel and concrete, expecting it to stand for fifty years.",
                "correct": false
              }
            ]
          }
        ]
      }
    },
    {
      "id": "site_3_field_interview",
      "title": "Site 3 — The Field Interview",
      "cluster": "phrasal verbs: find out, point out, give up, turn into",
      "intro": "Interview notes from a village far away. Learn the meanings, then find the phrases in context.",
      "preteach": {
        "heading": "Today''s words - 4 to learn",
        "words": [
          "find out",
          "point out",
          "give up",
          "turn into"
        ]
      },
      "matching": {
        "stage1_prompt": "Match each word to its meaning.",
        "stage2_prompt": "Pick the right word for each sentence.",
        "stage2_items": [
          {
            "target": "find out",
            "sentence": "We need to ___ what happened."
          },
          {
            "target": "point out",
            "sentence": "Please ___ the road on the map."
          },
          {
            "target": "give up",
            "sentence": "Do not ___ after one bad day."
          },
          {
            "target": "turn into",
            "sentence": "The old room can ___ a lab."
          }
        ]
      },
      "passages": [
        {
          "id": "s3_p1",
          "text": "At a village far from the city, we sat down with a local guide named Mira. We had come to find out the truth about the missing supply trucks. From her contacts, we were sorry to find out that the village school had also closed two months earlier. Later, she will point out the hidden trade routes on the map.",
          "targets": [
            {
              "word": "find out",
              "scored": true,
              "sense": "discover by investigation"
            },
            {
              "word": "find out",
              "scored": true,
              "sense": "learn by being told"
            },
            {
              "word": "point out",
              "scored": true
            }
          ],
          "ambient": []
        },
        {
          "id": "s3_p2",
          "text": "That afternoon, we met two farmers who refused to give up on their land, even after the long drought. We asked them to point out the fields they had lost. One of them said the family farm could turn into a small research site if it would help others avoid the same loss.",
          "targets": [
            {
              "word": "give up",
              "scored": true
            },
            {
              "word": "point out",
              "scored": true
            },
            {
              "word": "turn into",
              "scored": true
            }
          ],
          "ambient": [
            "avoid"
          ]
        }
      ],
      "tail": {
        "variant": "d",
        "items": [
          {
            "id": "s3_t1",
            "target": "give up",
            "prompt": "Which passage uses *give up* to mean stop trying?",
            "options": [
              {
                "id": "A",
                "text": "After three failed harvests, some families chose to give up and move to the city.",
                "correct": true
              },
              {
                "id": "B",
                "text": "When the inspectors arrived, the storehouse manager agreed to give up the keys without argument.",
                "correct": false
              }
            ]
          },
          {
            "id": "s3_t2",
            "target": "turn into",
            "prompt": "Which passage uses *turn into* to mean become something else?",
            "options": [
              {
                "id": "A",
                "text": "If the soil dries out further, this whole valley could turn into desert within a generation.",
                "correct": true
              },
              {
                "id": "B",
                "text": "The supply truck turned into the muddy lane and stopped near the warehouse.",
                "correct": false
              }
            ]
          }
        ]
      }
    },
    {
      "id": "site_4_heated_briefing_room",
      "title": "Site 4 — The Heated Briefing Room",
      "cluster": "debate / evidence / ring a bell / pick and choose",
      "intro": "Briefing-room notes. Learn the meanings, then find the words in context.",
      "preteach": {
        "heading": "Today''s words - 4 to learn",
        "words": [
          "debate",
          "evidence",
          "ring a bell",
          "pick and choose"
        ]
      },
      "matching": {
        "stage1_prompt": "Match each word to its meaning.",
        "stage2_prompt": "Pick the right word for each sentence.",
        "stage2_items": [
          {
            "target": "debate",
            "sentence": "The team will ___ the plan today."
          },
          {
            "target": "evidence",
            "sentence": "We need more ___ before deciding."
          },
          {
            "target": "ring a bell",
            "sentence": "Does that name ___?"
          },
          {
            "target": "pick and choose",
            "sentence": "You cannot ___ only easy jobs."
          }
        ]
      },
      "passages": [
        {
          "id": "s4_p1",
          "text": "In the evening, the team gathered in a heated briefing room to debate the next steps. The team leader presented the latest evidence from the village interviews. He asked the team, does the name Mira ring a bell? He warned us not to pick and choose only the easiest clues.",
          "targets": [
            {
              "word": "debate",
              "scored": true
            },
            {
              "word": "evidence",
              "scored": true
            },
            {
              "word": "ring a bell",
              "scored": true
            },
            {
              "word": "pick and choose",
              "scored": true
            }
          ],
          "ambient": []
        },
        {
          "id": "s4_p2",
          "text": "Two hours later, the debate had narrowed. We compared local stories with the lab data, and the village interviews provided clearer evidence than the numbers. The team agreed to focus on the failed farms first.",
          "targets": [
            {
              "word": "debate",
              "scored": true
            },
            {
              "word": "evidence",
              "scored": true
            }
          ],
          "ambient": []
        }
      ],
      "tail": {
        "variant": "c",
        "items": [
          {
            "id": "s4_t1",
            "target": "ring a bell",
            "meaning_cue": "Which expression means *to sound familiar*?",
            "passage": "When the lab director read out the supplier names, none of them were known to us. But the third name on the list did ring a bell. We had heard it during a village interview the day before."
          },
          {
            "id": "s4_t2",
            "target": "pick and choose",
            "meaning_cue": "Which expression means *to be picky*?",
            "passage": "With the budget cut in half, the project leader explained that we could no longer pick and choose between research sites. Every remaining site would have to count toward the final report."
          }
        ]
      }
    },
    {
      "id": "final_briefing",
      "title": "Final Briefing — File the Report",
      "cluster": "high-priority items return for their 3rd context",
      "intro": "Final round. Same words return. Jokers reset.",
      "is_final_briefing": true,
      "joker_replenishment": true,
      "passages": [
        {
          "id": "fb_p1",
          "text": "In our final report, we will point out three patterns. The crop failures share a clear cause: a sudden shift in rainfall that did not give up after one season. The villages that were prepared had already been told to consider local seed banks years before. Most failed regions did not react in time.",
          "targets": [
            {
              "word": "point out",
              "scored": true
            },
            {
              "word": "give up",
              "scored": true
            },
            {
              "word": "consider",
              "scored": true
            },
            {
              "word": "react",
              "scored": true
            }
          ],
          "ambient": []
        },
        {
          "id": "fb_p2",
          "text": "To find out what works long-term, we suggest a small set of pilot projects. The dangers should ring a bell after this expedition: past pilots often turn into expensive failures when the funding stops. We must not pick and choose only the easy regions for the next round.",
          "targets": [
            {
              "word": "find out",
              "scored": true
            },
            {
              "word": "ring a bell",
              "scored": true
            },
            {
              "word": "turn into",
              "scored": true
            },
            {
              "word": "pick and choose",
              "scored": true
            }
          ],
          "ambient": []
        }
      ],
      "final_hunt": {
        "instruction": "Final hunt. No clues this time - tap every vocabulary word you can find. Finish whenever you like, but more finds mean more points.",
        "finish_warning": "Are you sure you want to finish? Any words you have not tapped will not score.",
        "passage": "After two months in the field, our team must consider what we have seen and find out which patterns truly matter. The agriculture sector remains under pressure, and hunger has not gone away - it has only changed shape. We point out three problems in our final notes. First, the loss of soil quality is not a temporary setback; it can turn into a long-term crisis if no one acts. Second, the recommended crops do not always fit local conditions. Third, the public debate has been loud, but the evidence on the ground is harder to read. Some leaders have begun to give up, yet our team will not give up so easily. Many regions ring a bell from past expeditions: villagers ask for brain food for their children, but concentration is hard when meals are uncertain. We cannot pick and choose only the easy cases. People react to outside help in very different ways. The full report will follow.",
        "targets": [
          "consider",
          "find out",
          "agriculture",
          "hunger",
          "point out",
          "temporary",
          "turn into",
          "recommended",
          "debate",
          "evidence",
          "give up",
          "ring a bell",
          "brain food",
          "concentration",
          "pick and choose",
          "react"
        ]
      }
    }
  ]
};
