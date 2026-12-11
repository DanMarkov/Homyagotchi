window.__FR_DELF__ = {
  "sets": [
    {
      "id": "delf_b1_set1",
      "level": "B1",
      "title_ru": "Пробный сет B1",
      "title_fr": "Sujet blanc B1",
      "emoji": "📝",
      "color": "#b388ff",
      "tasks": [
        {
          "type": "listening",
          "id": "t_listen1",
          "title_ru": "Compréhension orale",
          "title_fr": "Compréhension orale",
          "audio": [
            "Bonjour madame, je voudrais un billet pour Lyon, s'il vous plaît.",
            "Le train part à quatorze heures trente de la gare centrale. Voilà votre billet.",
            "Merci beaucoup ! Et où est le quai numéro cinq ?",
            "Le quai cinq est juste en face de la sortie. Bon voyage !"
          ],
          "questions": [
            {
              "type": "choice",
              "q": "Куда едет клиент?",
              "options": [
                "В Лион",
                "В Марсель",
                "В Париж"
              ],
              "ok": 0,
              "tip": "«un billet pour Lyon» — билет в Лион."
            },
            {
              "type": "choice",
              "q": "Во сколько отправляется поезд?",
              "options": [
                "В 13:30",
                "В 14:30",
                "В 15:00"
              ],
              "ok": 1,
              "tip": "«quatorze heures trente» = 14:30."
            },
            {
              "type": "truefalse",
              "q": "Служащая сказала, что перрон №5 — напротив выхода.",
              "ok": true,
              "tip": "«Le quai cinq est juste en face de la sortie» — перрон 5 прямо напротив выхода."
            },
            {
              "type": "tf3",
              "q": "Клиент просит билет в Лион.",
              "ok": 0,
              "tip": "В диалоге это сказано прямо → Vrai (верно)."
            },
            {
              "type": "tf3",
              "q": "Поезд прибывает в Лион в 18:00.",
              "ok": 2,
              "tip": "Про время прибытия ничего не сказано → Non dit (не сказано)."
            }
          ]
        },
        {
          "type": "reading",
          "id": "t_read1",
          "title_ru": "Compréhension écrite",
          "title_fr": "Compréhension écrite",
          "minutes": 12,
          "text": [
            "Le télétravail est devenu très populaire en France. Beaucoup de salariés travaillent de chez eux deux ou trois jours par semaine.",
            "Pour certains, c'est une excellente solution : ils gagnent du temps et ils sont moins fatigués. Pour d'autres, c'est difficile de séparer le travail et la vie personnelle.",
            "Les entreprises doivent donc organiser le télétravail avec attention, par exemple avec des réunions régulières en visioconférence."
          ],
          "questions": [
            {
              "type": "choice",
              "q": "Сколько дней в неделю многие сотрудники работают из дома?",
              "options": [
                "Один день",
                "Два-три дня",
                "Пять дней"
              ],
              "ok": 1,
              "tip": "«deux ou trois jours par semaine» — два-три дня в неделю."
            },
            {
              "type": "truefalse",
              "q": "Все сотрудники довольны удалённой работой.",
              "ok": false,
              "tip": "«Pour d'autres, c'est difficile» — не все довольны."
            },
            {
              "type": "tf3",
              "q": "Текст утверждает, что все работают из дома пять дней в неделю.",
              "ok": 1,
              "tip": "В тексте «deux ou trois jours» — 2–3 дня, а не 5 → утверждение ложно: Faux (неверно)."
            },
            {
              "type": "choice",
              "q": "Что советует текст компаниям?",
              "options": [
                "Регулярные онлайн-встречи",
                "Запретить видеозвонки",
                "Сократить зарплату удалёнщикам"
              ],
              "ok": 0,
              "tip": "«des réunions régulières en visioconférence» — регулярные встречи в видеоконференции."
            }
          ]
        },
        {
          "type": "writing",
          "id": "t_write1",
          "title_ru": "Expression écrite",
          "title_fr": "Expression écrite",
          "prompt_ru": "Вы участвовали в школьном обмене во Франции. Напишите формальное письмо (120–160 слов) французскому корреспонденту: поблагодарите за приём, расскажите об одном дне поездки и пригласите его в гости.",
          "prompt_fr": "Vous avez participé à un échange scolaire en France. Écrivez une lettre formelle (120–160 mots) à votre correspondant français : remerciez-le pour l'accueil, racontez une journée du séjour et invitez-le chez vous.",
          "minWords": 120,
          "maxWords": 160,
          "model_fr": [
            "Madame, Monsieur,",
            "Je vous écris pour vous remercier de votre accueil chaleureux pendant mon séjour chez vous. Grâce à vous, j'ai découvert la cuisine française et j'ai beaucoup progressé en français.",
            "Un jour, nous sommes allés au marché avec votre famille. C'était très intéressant de voir les produits locaux et de parler avec les commerçants. J'ai acheté du fromage et du pain pour ma famille.",
            "Je serais très heureux de vous accueillir chez moi l'été prochain. Venez en juillet, nous irons à la mer ensemble et nous visiterons le vieux centre de notre ville !",
            "Bien cordialement,"
          ]
        }
      ]
    }
  ]
};
