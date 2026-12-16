-- MyEden SD@CMS — phase 1 seed: centre details from the letterheads, levels, programmes, form templates (from the centres'
-- v.042026 forms, CLC 16 Dec 2026: standard text for all centres, English version, details to confirm logged as pending items).

update public.sd_centres set legal_name = 'Pusat Jagaan Kanak-Kanak Eden', ssm_no = '200803124302 (JM0517526-P)',
  address = '22A & 24A, Jalan Indah 16/5, Taman Bukit Indah, 79100 Iskandar Puteri, Johor.', phone = '+6016-219 1170',
  email = 'myedengroup.sb@gmail.com', hours = 'from 08:00 a.m. to 08:00 p.m.', centre_word = 'Daycare Center',
  letterhead = 'assets/letterheads/eden-childcare.jpg', logo = '' where code = 'EDEN_CC';
update public.sd_centres set legal_name = 'Taska Genius Eden', ssm_no = '202503201441 (003756232-H)',
  address = '63, Jalan Indah 19/1, Taman Bukit Indah, 79100 Iskandar Puteri, Johor.', phone = '+6016-219 1170',
  email = 'myedengroup.sb@gmail.com', hours = 'from 08:00 a.m. to 06:00 p.m.', centre_word = 'Daycare Center',
  letterhead = 'assets/letterheads/taska-genius-eden.jpg', logo = 'assets/logos/taska-genius-eden.png' where code = 'TASKA_GE';
update public.sd_centres set legal_name = 'Tadika Genius Eden', ssm_no = '202103339077 (003340602-M)',
  address = '83, Jalan Indah 19/3, Taman Bukit Indah, 79100 Iskandar Puteri, Johor.', phone = '+6016-219 1170',
  email = 'myedengroup.sb@gmail.com', hours = '', centre_word = 'Kindergarten',
  letterhead = 'assets/letterheads/tadika-genius-eden.jpg', logo = 'assets/logos/genius-eden.jpg' where code = 'TADIKA_GE';
update public.sd_centres set legal_name = 'Tadika Happy Dino', ssm_no = '202503269008 (AS0502916-P)', registration_no = 'J5B1483',
  address = '1, Jalan Indah 10/11, Taman Bukit Indah, 79100 Iskandar Puteri, Johor.', phone = '+6016-219 1170',
  email = 'myedengroup.sb@gmail.com', hours = '', centre_word = 'Kindergarten',
  letterhead = 'assets/letterheads/tadika-happy-dino.jpg', logo = 'assets/logos/happy-dino.jpg' where code = 'TADIKA_HD';

insert into public.sd_levels (code, name, age_from_months, age_to_months, sort) values
  ('INFANT', 'Infant (0 to 18 months)', 0, 18, 10),
  ('PLAYGROUP', 'Playgroup (18 months to 3 years)', 18, 36, 20),
  ('NURSERY1', 'Nursery 1 (3 years)', 36, 48, 30),
  ('NURSERY2', 'Nursery 2 (4 years)', 48, 60, 40),
  ('K1', 'K1 (5 years)', 60, 72, 50),
  ('K2', 'K2 (6 years)', 72, 84, 60),
  ('STD1', 'Standard 1', 84, 96, 71), ('STD2', 'Standard 2', 96, 108, 72), ('STD3', 'Standard 3', 108, 120, 73),
  ('STD4', 'Standard 4', 120, 132, 74), ('STD5', 'Standard 5', 132, 144, 75), ('STD6', 'Standard 6', 144, 156, 76),
  ('FORM1', 'Form 1', 156, 168, 81), ('FORM2', 'Form 2', 168, 180, 82), ('FORM3', 'Form 3', 180, 192, 83),
  ('FORM4', 'Form 4', 192, 204, 84), ('FORM5', 'Form 5', 204, 216, 85)
on conflict (code) do nothing;

insert into public.sd_programmes (code, name, centre_kinds, sort) values
  ('CC_FULL', 'Childcare - Full Day', '{childcare,taska}', 10),
  ('CC_HALF', 'Childcare - Half Day', '{childcare,taska}', 20),
  ('CC_24H', 'Childcare - 24 Hour', '{childcare}', 30),
  ('KINDERGARTEN', 'Kindergarten', '{tadika}', 40),
  ('SCHOOL_HOLIDAY', 'School Holidays / No School', '{childcare}', 50),
  ('ENRICH_ART', 'Enrichment - Art & Craft', '{childcare,tadika}', 60),
  ('ENRICH_TKD', 'Enrichment - Taekwondo', '{childcare,tadika}', 70),
  ('TUITION', 'Tuition (TEC)', '{childcare,tuition}', 80),
  ('TUITION_ONLINE', 'Online Tuition', '{childcare,tuition}', 90)
on conflict (code) do nothing;

-- form templates. Placeholders: {{centre_name}} {{CENTRE_NAME}} {{centre_word}} {{hours}} {{guardian_name}} {{guardian_ic}}
-- {{child_names}} {{children_table}} {{emergency_contacts}} {{media_choice}} {{date}}
insert into public.sd_form_templates (code, version, title, body, status, published_at) values
('tnc', '2026.04', 'TERMS AND CONDITIONS OF {{CENTRE_NAME}}', $t$
1. Children are prohibited to wear or bring any precious item(s) to {{CENTRE_NAME}} at all times. We shall not be held liable for the loss of any precious item(s) in any circumstances.
2. Parents/Guardian are advised to clean/shower/bath your child(ren) before sending them to the centre.
3. Parents/Guardian may bring outside foods and drinks for your own child(ren). However, we shall not be held liable should there be any problems occurs thereon due to the foods and drinks, such as but not limited to food poisoning.
4. NON-INFECTIOUS DISEASES - Parents/Guardians must ensure that their child(ren) is in good health before sending them to the centre. If child(ren) is found to be unhealthy, parents/guardians must inform the Teacher or Person in Charge so that proper arrangement could be made.
5. INFECTIOUS DISEASES (refer to but not limited to Covid-19, Foot, Hand and Mouth Disease (HFMD), chickenpox, red-eye disease, influenza A/B and any other infectious diseases officially listed by the Ministry of Health Malaysia). Parents/Guardians are STRICTLY PROHIBITED from sending any of their child(ren) who is/are infected by such diseases listed/not listed above to {{CENTRE_NAME}} until it is confirmed by a Certified Medical Officer/Doctor that the child(ren) has been fully recovered.
** Please take note that no refund shall be entertained/applicable for the absent of the child(ren) due to any reason whatsoever and the number of days absent cannot be brought forward to the next calendar month for a mean of childcare or any fee deduction if the parents/guardians need to look after their own child.
6. Smoking, spitting and littering are STRICTLY prohibited within and outside of the {{centre_name}}'s vicinity.
7. When parents/guardians come to fetch or leave their child(ren) at {{CENTRE_NAME}}, please follow the traffic rules. Do not park your car at will as to prevent traffic congestion or cause inconveniences to the neighbours and others.
8. FOR SECURITY AND SAFETY REASONS, Parents or Guardians are not permitted to enter the interior and kitchen area of {{CENTRE_NAME}} without permission from the Management/Person in Charge.
9. Should parents or guardians have the intention to bring their child(ren) out or home during the operation hours of {{CENTRE_NAME}}, Parents or Guardians are required to inform the teacher or Person in Charge before taking the child(ren) out or home. ONLY Registered parents or guardians are allowed to bring their child(ren) out of the centre's premise. If parents or guardians intend to let any other person(s) to fetch their child(ren), a written confirmation or approval through social media or chatting apps or messaging together with a photo of that person(s) must be given to the Person in Charge or Management for safety and security purpose. Otherwise, NO authorization will be given for the child to leave the Centre's premise.
10. Parents or Guardians are required to notify the Person in Charge/Management if the child(ren) is or are unable to come to the centre for logging purpose.
11. Parents or Guardians are advised to leave important messages via written note or SMS or social media or chatting apps (example: type and dosage of medication for child(ren) etc.) to the Person in Charge or Management so that proper action could be taken. We shall not be liable for any cause(s) occurs thereon due to any misinformation or lack of information.
12. It is the responsibility of parents or guardians to inform the Person In Charge or Management of {{CENTRE_NAME}} if there is any change of personal information so that the latest information could be updated. (Example: change of address or contact number).
13. Parents or Guardians must make full childcare fee(s) payment on or before 7th of each calendar month. Parents or Guardians are not allowed to make payment by installment or be in arrears of any childcare fee(s). Any further information about registration fee, half yearly or annual fee, monthly charges, daily charges and overtime charges, please refer to the Person in Charge or Management of {{CENTRE_NAME}}. Please be informed that no monthly childcare fee will be charged if the child(ren) is NOT under our care for a full calendar month. A full month's childcare fee will be charged even if the child(ren) is to be sent to the Centre for a ONE day's care during any day of the calendar month.
14. {{CENTRE_NAME}} normal operation hour is from Mondays to Fridays ONLY, starting {{hours}} daily. An extra charge (excluding monthly childcare fee) will be charged for other services requested (for more details, please refer to our person in charge).
15. SATURDAYS AND SUNDAYS are non-working days for {{CENTRE_NAME}}. However, in order to ease and to help the working parents or guardians, we would provide childcare services only for our existing customers with an extra charge (excluding monthly childcare fee, please refer to our person in charge for more details).
** Please be informed that {{centre_name}} reserves the rights and without conditions to NOT providing any childcare services or to entertain any parents or guardians should there be any sudden case, events, public holiday(s) or incidents whatsoever that occurs during any of the Saturdays and Sundays. (An early notice will be given for such happening and parents or guardians may refer to our centre's holidays list. However, parents or guardians are advised to seek for early confirmation if they are planning for childcare services during any of the Saturdays and/or Sundays.)
16. Please notify the Person in Charge or Management of {{CENTRE_NAME}} one (1) month earlier should parents or guardians wish to terminate our childcare services.
17. The management of {{CENTRE_NAME}} will be at our best effort in making sure that all our staff provide the best and highest standard of services to the child(ren) entrusted to us. However, parents or guardians have the full responsibility in making sure of the wellbeing of their own child(ren). In order to do so, the cooperation and understanding between parents/guardians and {{CENTRE_NAME}} is most important.
18. {{centre_name}} reserves the full rights and without any conditions to make amendments to the above Terms and Conditions where and when it deemed necessary. Other language(s) of translation of the [Terms and Conditions of {{centre_name}}] will be provided if requested, ONLY for translation purpose. The English version of the Terms and Conditions of {{centre_name}} will be referred to as the official document.
19. Acknowledgement of the above terms and conditions, THE ENGLISH VERSION MUST BE SIGNED by parents or guardians (a copy to be kept by parents or guardians).

I, {{guardian_name}} (parent's or guardian's name), parent or guardian of {{child_names}} (Child's Name) hereby acknowledged that I have fully read, understood, accept and will obey the above {{CENTRE_NAME}}'s terms and conditions. I agree and understand that should there be any dispute or conflict arises thereof which is against any of the above listed terms and conditions, and under any circumstances that if both parties could not reach into a solvable solution, {{CENTRE_NAME}} has the right to terminate all the childcare services provided by giving a one-month notice. {{CENTRE_NAME}} and all its employees shall not be held liable for such an event.
$t$, 'published', now()),
('indemnity', '2026.04', 'Indemnity Letter', $t$
I, the undersigned, {{guardian_name}} (full name) being the father/mother/legal guardian of
{{child_names}}
Hereby agree to the terms and conditions below and undertake to abide by them while my child/children is/are in the care of {{centre_name}}.
1. I hereby waive all claims I may have against {{centre_name}}, its owner or staff arising from injury, accident, any contagious illnesses such as COVID-19, HFMD, influenza A/B, flu, chicken pox and any other cause involving the above-mentioned child/children, and hereby indemnify the {{centre_word}} against all such claims and any refund of fees paid.
2. I hereby authorize {{centre_name}} to take all steps, which is in its absolute discretion may deem necessary, to have the said child/children admitted to a clinic or hospital and treated by a doctor or other medical attendant. I further understood that I shall be held responsible for the payment of medical and/or hospital bills arising from the treatment.
3. In case of an emergency arising or in the event of the {{centre_word}} for any reason, we hereby nominate any authorized person of the {{centre_word}} to act in loco parentis in our joint name and stead in the sole discretion of such person as he or she may deem fit best serve the interests of our child in the said prevailing circumstances. In this respect we furthermore absolve and hold indemnified the said person responsible for all and any act or deed as he or she may, in the fulfilment of these discretionary rights in the said circumstances and as may subsequently be regarded as holding him or her and the said {{centre_word}}, harmless from any claim or action in damages.
4. I hereby give permission to the transportation of said child in the {{centre_word}} vehicle for the abovementioned purposes.
5. Our child/children, who is/are attending your {{centre_word}} is/are placed voluntarily by us into custody and care of the childminder/s in charge and all people duly delegated by the {{centre_word}} to supervise, teach and give general care to the children, of whom our child/children will form one such member.
6. We record that we are fully aware of and have personally inspected the grounds and the facilities, including the building and apparatus designated by the {{centre_word}} for the child and record further that we declare ourselves to be fully satisfied with the nature and locality of the apparatus.
7. As parents/guardians, we accept the fact that any child, including our child/children, can suffer an injury of a greater or lesser degree in the course of any specific activity, despite all diligent care as may be taken by the delegated {{centre_word}} person in charge.
8. We also accept that any child, including our child/children, may be ill with a contagious or non-contagious illness at any time during the attendance of our child at the {{centre_word}}, or may come into contact with a child carrying a similar disease.
9. We accordingly indemnify and do not hold the {{centre_word}} responsible for any damage or claims from any case whatsoever which may give rise to our child/children suffering any bodily, or any other injury of whatsoever nature.
10. I accept that this general indemnity shall remain in force for the full duration of my child's/children's registration at {{centre_name}}. I further undertake to furnish the {{centre_word}} with any alterations to the required information.
11. We record that we are fully aware and have read the Rules and Conditions of acceptance, of the {{centre_word}} and declare ourselves to be acquainted and fully satisfied with the said rules and conditions.

People to call in case of emergency:
{{emergency_contacts}}
$t$, 'published', now()),
('media_consent', '2026.04', '孩子影片、相片、媒体使用和发布同意书 / Permission to Publish Child''s Videos, Photos and Medias Consent Form', $t$
{{children_table}}
在特别节目下，我们有机会分享孩子的成就和活动。为此，我们可能会为孩子拍照，录音，录像和制作其它印制文件。伊甸园集团及其所有旗下公司单位可能会透过出版物和市场营销材料（数码和印刷）、报章、电视台、社交媒体以及其它印刷和数码媒体出版物共享这些媒体图像和录像。
此类出版物可能包括但不限制于：公开展示的照片、新闻稿、采访、广告传单、报纸文章、新闻通讯和任何社交媒体。这些出版物将成为伊甸园集团及其所有旗下公司的财产。请在以下说明您是否同意伊甸园集团及其所有旗下公司收集和发布这些媒体图像。
若您有意不再让任何有关孩子以上所提的资讯被分享，请您必须给予本公司书面上的通知，其要求将从书面通知的日期起生效。只要您的孩子仍旧是伊甸园集团及其所有旗下公司的学生的条件之下，这份同意书将继续保持有效。
During special occasions, we have opportunities to share the accomplishments and activities of our students. To do this, we may take photographs, voice recordings, video recordings and other visual documentation of students. Myeden Group Sdn. Bhd. and its subsidiary companies may share these images or recordings in our publications and marketing materials (both digital and printing), and we may also share these media images and recordings with newspaper, TV stations, social medias and other printing and digital media publications.
Such publications may include, but not limited to publicly displayed photographs, press releases, interviews, advertising brochures, newspaper articles, newsletters and any social media outlets. These publications become property of Myeden Group Sdn. Bhd. and its subsidiary companies. Please indicate below whether you consent for these media images to be gathered and published.
If you wish to stop us to continue sharing of the abovementioned information of your child, please give us a written request and the request will take effect from the date of the letter. Please take note that this consent letter will remain effective while your child is still under Myeden Group Sdn. Bhd. and its subsidiary companies.
我承认，我具有代表上述未成年孩童签署此表格的法律权限。
I acknowledge that I have legal authority to sign this form on behalf of the minor(s) named above.
{{media_choice}}
$t$, 'published', now());

insert into public.sd_pending_items (topic, detail, centre_id) values
  ('Tadika operating hours', 'The forms give no hours for the Tadikas. T&C item 14 prints a blank until hours are set in Centres.', (select id from public.sd_centres where code = 'TADIKA_GE')),
  ('Tadika operating hours', 'The forms give no hours for the Tadikas. T&C item 14 prints a blank until hours are set in Centres.', (select id from public.sd_centres where code = 'TADIKA_HD')),
  ('Weekend care clause (T&C item 15)', 'Taken from the Eden Childcare T&C. Confirm whether weekend care applies to every centre, especially the Tadikas and Taska.', null),
  ('Items to bring list', 'The Chinese Eden Childcare T&C (item 17) lists items to bring (toothbrush, two sets of clothes, towel, milk powder, laundry bag, sleeping bag, water bottle). The English version has no such item. Add to the English T&C?', (select id from public.sd_centres where code = 'EDEN_CC')),
  ('Chinese T&C hours and charges', 'Chinese Eden Childcare T&C says 05:00 a.m. to 08:30 p.m. and lists weekend / Friday / overnight charges (RM50 age 7 and above, RM120 age 7 and below overlap at 7); the English says 08:00 a.m. to 08:00 p.m. with no amounts. The English version is used.', (select id from public.sd_centres where code = 'EDEN_CC')),
  ('Taska T&C numbering', 'The Taska Genius Eden T&C skips items 15 and 17. The standard T&C (from Eden Childcare) is now used for Taska.', (select id from public.sd_centres where code = 'TASKA_GE')),
  ('Indemnity waiver wording', 'Item 1 waives all claims for injury. A lawyer should confirm whether this can be relied on under Malaysian consumer law before the online form is used.', null),
  ('DPO contact', 'Fill in the DPO email and phone in Settings, then publish the privacy notice.', null),
  ('Regulator registration numbers', 'JKM number for Taska Genius Eden, KPM number for Tadika Genius Eden (Tadika Happy Dino: J5B1483).', null);
