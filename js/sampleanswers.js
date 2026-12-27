// Claude Haiku 5.5's own replies to the requests Margin makes for the sample PDF, word for word, for reading it
// without a key (sample.js). Never edited: if one is wrong, or the sample changes, it is asked for again.
// How they were recorded: docs/superpowers/specs/2026-12-27-look-recent-pdfs-sample-design.md.
export const BY = "Claude Haiku 5.5";
export const ON = "2026-12-27";
// lines: what was highlighted. at: where, as [x, y, w, h] in fractions of the page.
export const PLACES = [
  {
    id: "average", page: 1,
    lines: "A function with jumps or corners can be made smooth by replacing each of its values with an average of the values nearby. This note explains why, in one variable.",
    at: [[0.117,0.217,0.766,0.016],[0.117,0.239,0.623,0.016]],
    answers: {
      intuition: "Title: Averaging nearby values smooths functions\n\nReplacing each value of a function with the average of its neighbours irons out sudden jumps and sharp corners, because every output now blends information from a small window around its input. Picture a jagged step: near the jump, the averaged value sits between the two sides, so the abrupt change becomes a gradual slope. Taking the window's weights to be a bump-shaped kernel, rather than a plain flat average, makes the result even more regular, since each averaged value then varies gently as the window slides. The note's aim is to show exactly why this works for a function of one variable.",
    },
  },
  {
    id: "integrable", page: 1,
    lines: "Throughout, f is a function on the real line whose absolute value has a finite integral; we call such a function integrable.",
    at: [[0.745,0.239,0.138,0.016],[0.117,0.26,0.766,0.016],[0.117,0.28,0.168,0.016]],
    answers: {
      define: "Title: Integrable functions have finite absolute integral\n\nA function $f$ is called integrable here when the integral of its absolute value, $\\int_{-\\infty}^{\\infty} |f(x)|\\,dx$, is a finite number, meaning the area between its graph and the horizontal axis does not blow up over the whole real line. The symbol $|f|$ denotes the absolute value of $f$, so $|f(x)|$ is the size of $f(x)$ with its sign ignored, and the integral sums these sizes over every point $x$ from $-\\infty$ to $\\infty$. The phrase \"the real line\" just means the set of all real numbers $x$, so the integral runs across the whole axis. The word \"finite\" rules out cases where that total area is infinite, which is why the note can later rely on such functions having well-behaved averages.",
      intuition: "Title: Integrable functions have finite absolute area\n\nA function is called integrable here when the total area between its graph and the horizontal axis is finite, once negative parts are counted as positive, so $\\int_{-\\infty}^{\\infty} |f(x)|\\,dx < \\infty$. Think of $|f|$ as a curve whose area under it does not blow up, even though the line stretches forever in both directions. This condition is what makes averaging work: a function with finite total size cannot have its averages drift off to infinity, so the sliding averages used to smooth $f$ stay controlled and well defined.",
    },
  },
  {
    id: "old-idea", page: 1,
    lines: "The idea is old and useful. Measured data is rough, and a moving average of it is easier to read.",
    at: [[0.117,0.312,0.766,0.016],[0.117,0.333,0.046,0.016]],
    answers: {
      intuition: "Title: Averaging nearby values smooths rough data\n\nReplacing each value with an average of its neighbours irons out sudden jumps and spikes, because a single unusual reading gets diluted by the values around it. Think of a jagged stock price chart: a seven-day moving average of $f(x)$ has fewer sharp wiggles than the raw daily prices, since each point now reflects a whole stretch of the series rather than one day alone. The same mechanism works for functions in general: convolving $f$ with a smoothing kernel $g$ gives $(f * g)(x) = \\int f(x-t)\\, g(t)\\, dt$, which averages $f$ over a window around $x$, so the result inherits the smoothness of $g$ even when $f$ itself has jumps.",
    },
  },
  {
    id: "close-to-smooth", page: 1,
    lines: "The same idea, made precise, shows that every integrable function is close to an infinitely differentiable one, which lets us prove statements for smooth functions first and then pass to the general case.",
    at: [[0.168,0.333,0.715,0.016],[0.117,0.353,0.766,0.016],[0.117,0.375,0.248,0.016]],
    answers: {
      intuition: "Title: Smoothing approximates any integrable function\n\nEvery integrable function can be approximated by an infinitely differentiable one, because averaging it over a small sliding window, as in the moving average above, replaces its jumps and corners with gentle curves while keeping it close to the original. Think of a staircase-shaped signal: each step gets blurred into a slope, and the blur can be made as small as you like by shrinking the window, so the smoothed version differs from the original by an arbitrarily small amount in the integral sense. Since the smoothed function is infinitely differentiable, one can first prove a statement, such as a result about derivatives or limits, for these smooth functions, where calculus tools apply without fuss, and then extend it to all integrable functions by approximation.",
    },
  },
  {
    id: "bump", page: 1,
    lines: "Definition 2.1 (Bump). A bump is an infinitely differentiable function φ that is never negative, is zero outside the interval from −1 to 1, and has total integral one.",
    at: [[0.117,0.451,0.766,0.016],[0.117,0.473,0.643,0.016]],
    answers: {
      define: "Title: Bump function definition\n\nA bump is a function that is smooth in the strongest sense, meaning $\\varphi$ can be differentiated any number of times, while also being nonnegative, vanishing outside $[-1, 1]$, and having area $1$ under its graph. The symbol $\\varphi$ is just a name for the function, and \"infinitely differentiable\" means every derivative $\\varphi', \\varphi'', \\varphi''', \\dots$ exists and is continuous, so there are no jumps or corners. \"Zero outside the interval from $-1$ to $1$\" means $\\varphi(x) = 0$ whenever $x < -1$ or $x > 1$, so the function is confined to a bounded region. \"Total integral one\" means $\\int_{-\\infty}^{\\infty} \\varphi(x)\\,dx = 1$, which is the normalisation that lets $\\varphi$ act as a weighted averaging kernel: averaging a function against it replaces each value with a weighted mean of nearby values, as the introduction describes.",
      intuition: "Title: Bump functions as smooth averaging weights\n\nA bump is a smooth weight that is nonnegative, vanishes outside $[-1, 1]$, and has total area one, so it can serve as a sliding window for averaging. Think of $\\varphi$ as a soft, bell-like pile of sand spread over $[-1, 1]$ with the total amount of sand equal to one: each point of the pile contributes a little weight, and the weights add to exactly one. Because $\\varphi$ is infinitely differentiable, the averages $\\int \\varphi(x - y) f(y)\\, dy$ inherit that smoothness, which is why the bump is the tool used to smooth a rough integrable $f$. The three conditions do distinct jobs: nonnegativity keeps the average between the smallest and largest nearby values, zero outside $[-1, 1]$ keeps the window local, and unit integral ensures a constant function is left unchanged.",
    },
  },
  {
    id: "figure", page: 1, boxed: true,
    lines: "−1 10Figure 1. A bump: smooth, zero outside [−1, 1], with area one beneath it.",
    at: [[0.25,0.505,0.55,0.13]],
    answers: {
      intuition: "Title: A bump smooths rough functions\n\n[[box: drawing]]\nI can see a blue bell-shaped curve on horizontal axis labelled $-1$, $0$, $1$, with the curve rising to a single peak at $0$ and meeting the axis at $\\pm 1$. The vertical axis is unlabelled, and the curve's exact height is not marked.\n\nAveraging a rough function $f$ against this bump gives a smooth result, because the smoothness comes from the bump rather than from $f$. The curve is $\\varphi$, which is zero outside $[-1, 1]$ and has total area $1$, and the scaled version $\\varphi_\\varepsilon$ is a narrow, tall copy of it. When the convolution $f \\ast \\varphi_\\varepsilon$ is differentiated, each derivative falls on $\\varphi_\\varepsilon$, which is smooth, so the jumps in $f$ are never differentiated.",
    },
  },
  {
    id: "squeeze", page: 1,
    lines: "For a width ε > 0 we squeeze the bump sideways and stretch it upwards so that its area stays one: φε(x) = φ(x/ε)/ε.",
    at: [[0.117,0.647,0.766,0.016],[0.117,0.668,0.235,0.019]],
    answers: {
      why: "Title: Rescaling a bump keeps area one\n\nThe step works because the substitution $x/\\varepsilon$ stretches the horizontal axis by a factor $\\varepsilon$, and dividing by $\\varepsilon$ in front compensates for that stretch so the total integral stays one. Indeed, substituting $u = x/\\varepsilon$ gives $\\int \\varphi_\\varepsilon(x)\\,dx = \\int \\varphi(u)\\,du = 1$, since $dx = \\varepsilon\\,du$ cancels the $1/\\varepsilon$ factor. The support also shrinks: $\\varphi_\\varepsilon$ is zero outside $[-\\varepsilon, \\varepsilon]$, because $\\varphi$ is zero outside $[-1,1]$, so as $\\varepsilon$ decreases the bump becomes narrower and taller while keeping its area.",
      intuition: "Title: Squeezing a bump keeps its area\n\nShrinking the width of the bump by a factor $\\varepsilon$ and raising its height by $1/\\varepsilon$ leaves the total area unchanged, which is what keeps the bump usable as an averaging kernel. Concretely, $\\varphi_\\varepsilon(x) = \\varphi(x/\\varepsilon)/\\varepsilon$ is supported on $[-\\varepsilon, \\varepsilon]$, and substituting $u = x/\\varepsilon$ gives $\\int \\varphi_\\varepsilon(x)\\,dx = \\int \\varphi(u)\\,du = 1$. As $\\varepsilon$ gets smaller, the bump becomes a tall, narrow spike that still carries unit mass, so averaging against it weights only values very close to each point.",
    },
  },
  {
    id: "convolution", page: 1,
    lines: "The average of f against this narrow bump is the convolution (f ∗ φε)(x) = ∫ f(y) φε(x − y) dy. (1)",
    at: [[0.357,0.668,0.514,0.016],[0.344,0.701,0.54,0.02]],
    answers: {
      define: "Title: Convolution as weighted local averaging\n\nThe lines hinge on the convolution, written $f \\ast \\varphi_\\varepsilon$, which is the new function obtained by sliding a narrow weight shape $\\varphi_\\varepsilon$ along the line and, at each point $x$, adding up the values of $f$ weighted by that shape. The integral $\\int f(y)\\,\\varphi_\\varepsilon(x-y)\\,dy$ does this: $y$ runs over all points, $f(y)$ is the value being averaged, and $\\varphi_\\varepsilon(x-y)$ is the weight, which is large when $y$ is close to $x$ and zero when it is far away. The bump $\\varphi_\\varepsilon$ is the smooth, non-negative function from the earlier definition, zero outside $[-\\varepsilon,\\varepsilon]$ and with total area one, so the weights act as a local average. The width parameter $\\varepsilon$ controls how narrow that averaging window is, and the area-one normalisation means the result is a true average rather than a scaled sum.",
      intuition: "Title: Convolution as a weighted local average\n\nEach value of $(f * \\varphi_\\varepsilon)(x)$ is a weighted average of $f$ near $x$, where the weights are given by the bump $\\varphi_\\varepsilon$ shifted so it is centred at $x$. The integral runs over $y$, and the factor $\\varphi_\\varepsilon(x - y)$ is largest when $y$ is close to $x$ and vanishes once $|x - y|$ exceeds $\\varepsilon$, so only values of $f$ within distance $\\varepsilon$ of $x$ contribute. Because $\\varphi_\\varepsilon$ has total area one, the weights sum to one, so the result really is an average of nearby values of $f$, and a jump in $f$ gets blurred over a window of width about $2\\varepsilon$.",
    },
  },
  {
    id: "nearby", page: 1,
    lines: "Only the values of f within distance ε of x enter the integral, and they are weighted by how close they are.",
    at: [[0.117,0.739,0.766,0.016],[0.117,0.76,0.121,0.016]],
    answers: {
      why: "Title: Convolution weights nearby values\n\nThe integral in equation (1) is taken over all $y$, but $\\varphi_\\varepsilon(x-y)$ is zero unless $|x-y| \\le \\varepsilon$, because the bump $\\varphi$ vanishes outside $[-1,1]$ and $\\varphi_\\varepsilon(t) = \\varphi(t/\\varepsilon)/\\varepsilon$ inherits that support, now stretched to $[-\\varepsilon,\\varepsilon]$. So the integrand only sees $f(y)$ for $y$ within $\\varepsilon$ of $x$. Inside that window, the factor $\\varphi_\\varepsilon(x-y)$ is larger when $y$ is nearer $x$, since the bump is tallest at its centre, so the nearby values count for more than the distant ones in the window.",
      intuition: "Title: Convolution weights nearby values by closeness\n\nThe convolution at a point $x$ is a weighted average, so only the part of $f$ near $x$ matters: values with $|y - x| > \\varepsilon$ are cut off because the bump $\\varphi_\\varepsilon(x - y)$ is zero there. Within that window, the bump is largest at $y = x$ and tapers toward the edges, so values right beside $x$ count for more than those at the edge. Think of taking a local mean where a neighbour's reading counts fully if they are standing next to you and hardly at all if they are at the edge of your reach.",
    },
  },
  {
    id: "lemma22", page: 1,
    lines: "Lemma 2.2. If f is integrable and φ is a bump, then f ∗ φε is infinitely differentiable, for every ε > 0.",
    at: [[0.117,0.791,0.766,0.019],[0.117,0.814,0.098,0.016]],
    answers: {
      intuition: "Title: Averaging makes functions infinitely smooth\n\nConvolving an integrable function with a bump produces a smooth result, because the smoothness is moved from the function onto the bump: in $f \\ast \\varphi_\\varepsilon(x) = \\int f(y)\\,\\varphi_\\varepsilon(x-y)\\,dy$, the variable $x$ appears only inside $\\varphi_\\varepsilon$, so every derivative in $x$ falls on the bump, which is infinitely differentiable. Concretely, differentiating under the integral sign gives $\\frac{d^k}{dx^k}(f \\ast \\varphi_\\varepsilon) = f \\ast \\varphi_\\varepsilon^{(k)}$ for every $k$, and each of these is finite because $f$ is integrable and $\\varphi_\\varepsilon^{(k)}$ is bounded and vanishes outside $[-\\varepsilon, \\varepsilon]$ shifted by $x$. The width $\\varepsilon > 0$ matters only in that it keeps the bump's derivatives bounded, since $\\varphi_\\varepsilon^{(k)}(t) = \\varepsilon^{-k-1}\\varphi^{(k)}(t/\\varepsilon)$ scales with $\\varepsilon$ but stays finite for each fixed $\\varepsilon$.",
    },
  },
  {
    id: "proof22", page: 1,
    lines: "Proof. In (1) the variable x appears only inside φε. Differentiating under the integral sign therefore moves every derivative onto the bump, which has derivatives of all orders, each of them bounded. The roughness of f is never touched.",
    at: [[0.117,0.845,0.766,0.019],[0.117,0.869,0.766,0.016],[0.117,0.89,0.462,0.016]],
    answers: {
      intuition: "Title: Differentiating the convolution moves derivatives onto the bump\n\nThe reason the averaged function is smooth is that all the difficulty can be shifted onto the bump $\\varphi_\\varepsilon$, which is already smooth, while the rough function $f$ is left alone. In equation (1), $x$ appears only in the factor $\\varphi_\\varepsilon(x - y)$, so when we differentiate $(f \\ast \\varphi_\\varepsilon)(x)$ with respect to $x$, we may pass the derivative inside the integral and let it act on $\\varphi_\\varepsilon$. Each $k$-th derivative then becomes $\\int f(y)\\, \\varphi_\\varepsilon^{(k)}(x - y)\\, dy$, and since the bump has derivatives of every order and each is bounded, this integral exists for every $k$. A simple picture: the roughness of $f$ is only ever integrated against, never differentiated, so its jumps never appear in the result.",
      why: "Title: Differentiating the convolution moves onto the bump\n\nDifferentiating under the integral sign is legitimate here, and it works because the derivative of $f \\ast \\varphi_\\varepsilon$ can be taken on the bump alone. In (1), the integrand is $f(y)\\varphi_\\varepsilon(x - y)$, and $x$ appears only in $\\varphi_\\varepsilon(x - y)$, so $\\frac{\\partial^k}{\\partial x^k}$ falls on $\\varphi_\\varepsilon$ and leaves $f(y)$ untouched. Each derivative $\\varphi_\\varepsilon^{(k)}$ is continuous and vanishes outside a bounded interval, hence is bounded by some constant $C_k$, so the derivative of the integrand is dominated by $|f(y)|$ times $C_k$, which is integrable because $f$ is integrable. That domination lets the derivative pass under the integral, and since this holds for every $k$, $f \\ast \\varphi_\\varepsilon$ is infinitely differentiable.",
    },
  },
  {
    id: "lemma23", page: 2,
    lines: "Lemma 2.3. The average is no larger than the function: the integral of |f ∗ φε| is at most the integral of |f|.",
    at: [[0.117,0.077,0.766,0.019],[0.117,0.101,0.15,0.016]],
    answers: {
      intuition: "Title: Averaging never increases total size\n\nAveraging a function over a sliding window cannot make its total absolute size grow: the integral of $|f * \\varphi_\\varepsilon|$ is at most the integral of $|f|$. The reason is that $\\varphi_\\varepsilon$ is never negative and has total area one, so $(f * \\varphi_\\varepsilon)(x)$ is a weighted average of the values of $f$ near $x$, and the size of an average is at most the average of the sizes. Concretely, $|(f * \\varphi_\\varepsilon)(x)| \\le \\int |f(y)|\\,\\varphi_\\varepsilon(x-y)\\,dy$, and integrating this over $x$ then swapping the order of integration, while using $\\int \\varphi_\\varepsilon = 1$, gives exactly $\\int |f|$.",
    },
  },
  {
    id: "proof23", page: 2,
    lines: "Proof. Take absolute values inside (1), integrate over x, and swap the order of integration. The inner integral of the bump is one.",
    at: [[0.117,0.131,0.766,0.016],[0.117,0.152,0.321,0.016]],
    answers: {
      intuition: "Title: Taking absolute values before integrating\n\nThe key move is that absolute values can only make the integrand bigger or leave it unchanged, so the averaged function's total size is controlled by the original's. Taking $|f \\ast \\varphi_\\varepsilon|$ and integrating over $x$ gives $\\int |\\int f(y)\\varphi_\\varepsilon(x-y)\\,dy|\\,dx$, and the bound $|\\int f(y)\\varphi_\\varepsilon(x-y)\\,dy| \\le \\int |f(y)|\\varphi_\\varepsilon(x-y)\\,dy$ (valid because $\\varphi_\\varepsilon \\ge 0$) lets us replace the averaged function by an average of $|f|$. Swapping the order of integration then turns $\\int \\int |f(y)|\\varphi_\\varepsilon(x-y)\\,dy\\,dx$ into $\\int |f(y)| \\left(\\int \\varphi_\\varepsilon(x-y)\\,dx\\right) dy$, and the inner integral over $x$ is the area of the squeezed bump, which equals $1$ by the choice $\\varphi_\\varepsilon(x)=\\varphi(x/\\varepsilon)/\\varepsilon$. What remains is exactly $\\int |f|$, which is the claimed bound.",
      why: "Title: Absolute values and swapping integrals\n\nThe step works because the absolute value of an average is at most the average of absolute values, and all the integrals involved are non-negative, so Tonelli-type swapping is legitimate. Concretely, $|(f \\ast \\varphi_\\varepsilon)(x)| = \\left|\\int f(y)\\,\\varphi_\\varepsilon(x-y)\\,dy\\right| \\le \\int |f(y)|\\,\\varphi_\\varepsilon(x-y)\\,dy$, since $\\varphi_\\varepsilon \\ge 0$ and the bound comes from the triangle inequality for integrals. Integrating this bound over $x$ and swapping the order of integration turns $\\int\\!\\int |f(y)|\\,\\varphi_\\varepsilon(x-y)\\,dx\\,dy$ into $\\int |f(y)|\\left(\\int \\varphi_\\varepsilon(x-y)\\,dx\\right)dy$. The inner integral is the total area of the bump $\\varphi_\\varepsilon$, which is one because the bump has total integral one and the rescaling $\\varphi(x/\\varepsilon)/\\varepsilon$ preserves that area, so the whole expression reduces to $\\int |f|$.",
    },
  },
  {
    id: "theorem31", page: 3,
    lines: "Theorem 3.1 (Approximation). Let f be integrable and φ a bump. Then the integral of |f ∗ φε − f| tends to zero as ε tends to zero.",
    at: [[0.117,0.132,0.767,0.016],[0.117,0.153,0.341,0.019]],
    answers: {
      define: "Title: Averages of a function converge to it\n\nThe lines hinge on the $\\ast$ symbol, which here denotes convolution: $(f \\ast \\varphi_\\varepsilon)(x)$ is a weighted average of $f$ near $x$, computed by integrating $f(y)\\varphi_\\varepsilon(x-y)$ over $y$. The bump $\\varphi$ is a smooth, nonnegative function vanishing outside $[-1,1]$ with total integral one, and $\\varphi_\\varepsilon(x) = \\varphi(x/\\varepsilon)/\\varepsilon$ is that bump squeezed to width $\\varepsilon$ while keeping area one. The absolute value $|f \\ast \\varphi_\\varepsilon - f|$ is the pointwise gap between the smoothed function and the original, and $\\int |\\cdot|\\,dx$ adds up that gap over the whole real line, so the statement says this total discrepancy shrinks to zero as the averaging window $\\varepsilon$ narrows.",
      intuition: "Title: Averages of a bump converge to f\n\nAveraging $f$ against an ever-narrower bump $\\varphi_\\varepsilon$ changes the function less and less, so the leftover difference $f \\ast \\varphi_\\varepsilon - f$ shrinks to nothing in the sense that its total absolute area goes to zero. The reason is that $\\varphi_\\varepsilon$ has area one and concentrates all its weight near $0$ as $\\varepsilon$ shrinks, so $f \\ast \\varphi_\\varepsilon(x)$ only mixes in values of $f$ very close to $x$, and for a continuous $f$ that mixture is almost exactly $f(x)$. Integrable $f$ may have jumps, but the average still only moves a little in the region where $f$ is well behaved, and the small portion of trouble near a jump carries little total area, so $\\int |f \\ast \\varphi_\\varepsilon - f|\\,dx$ tends to $0$ as $\\varepsilon \\to 0$.",
    },
  },
  {
    id: "proof31a", page: 3,
    lines: "Proof. Suppose first that f is continuous and zero outside a bounded interval. Such a function changes by less than any chosen amount over short enough distances, so each average in (1), which only sees values within ε of x, differs from f(x) by less than that amount once ε is small.",
    at: [[0.117,0.186,0.766,0.016],[0.117,0.207,0.766,0.016],[0.117,0.229,0.766,0.016],[0.117,0.249,0.199,0.016]],
    answers: {
      why: "Title: Continuous functions are locally nearly constant\n\nThe fact that makes this step work is that a continuous function, which vanishes outside a bounded interval, is uniformly continuous: for any tolerance you choose, there is a distance $\\delta > 0$ such that points closer than $\\delta$ have function values differing by less than that tolerance. Once $\\varepsilon$ is smaller than $\\delta$, every value $f(y)$ with $|y - x| < \\varepsilon$ lies within the tolerance of $f(x)$. The average in (1) is a weighted sum of such values, with weights $\\varphi_\\varepsilon(x-y)$ that are nonnegative and integrate to one, so the average itself must lie within the same tolerance of $f(x)$. That is the precise sense in which the averages in equation (1) differ from $f(x)$ by less than any chosen amount when $\\varepsilon$ is small.",
      intuition: "Title: Continuous functions are locally nearly constant\n\nA continuous function that vanishes outside a bounded interval cannot jump, so its values at nearby points are close to each other. Picture a smooth hill: if you average its height over a tiny window around $x$, you get almost exactly the height at $x$, because the window only contains points whose heights are nearly the same. Given any tolerance, there is therefore a width $\\varepsilon$ small enough that every window of that width gives an average within the tolerance of $f(x)$. Since the average in (1) uses only values within $\\varepsilon$ of $x$, and the bump has total weight one, the convolution $f \\ast \\varphi_\\varepsilon$ agrees with $f$ to within that tolerance once $\\varepsilon$ is small.",
    },
  },
  {
    id: "proof31b", page: 3,
    lines: "For a general integrable f, choose a continuous g of that kind with the integral of |f − g| small. By Lemma 2.3 the averages of f and of g are then just as close to each other, and the three small differences add up.",
    at: [[0.321,0.249,0.562,0.016],[0.117,0.271,0.766,0.016],[0.117,0.292,0.451,0.016]],
    answers: {
      why: "Title: Approximating integrable functions by continuous ones\n\nThe step works because the averaging operation never makes the integral of the difference larger, so an error that is small in the integral stays small after averaging. Lemma 2.3 says that the integral of $|f \\ast \\varphi_\\varepsilon|$ is at most the integral of $|f|$, and since averaging is linear, $f \\ast \\varphi_\\varepsilon - g \\ast \\varphi_\\varepsilon = (f - g) \\ast \\varphi_\\varepsilon$, so applying the lemma to $f - g$ gives $\\int |f \\ast \\varphi_\\varepsilon - g \\ast \\varphi_\\varepsilon| \\le \\int |f - g|$, which is small by choice of $g$. The total error is then split into three pieces: the difference between $f$ and $g$ (small by the choice of $g$), the difference between $g \\ast \\varphi_\\varepsilon$ and $g$ (small for small $\\varepsilon$ by the continuous case), and the averaged difference just bounded, and the triangle inequality adds these three small quantities into one small bound.",
      intuition: "Title: Approximating integrable functions by continuous ones\n\nThe idea is that a rough integrable function can be replaced by a nearby continuous one, and averaging preserves closeness, so the error in the averages is controlled by the error in the original functions. Write $f$ as the rough function and $g$ as a continuous stand-in whose difference $\\int |f - g|$ is as small as we like. Lemma 2.3 says averaging never increases the total size of $f-g$, because $\\int |(f-g) \\ast \\varphi_\\varepsilon| \\le \\int |f-g|$, and since convolution is linear, $f \\ast \\varphi_\\varepsilon - g \\ast \\varphi_\\varepsilon = (f-g) \\ast \\varphi_\\varepsilon$. So the averages of $f$ and $g$ differ by at most the small amount $\\int |f-g|$, and the three error pieces (the approximation of $g$ by its average, the averaging of $f-g$, and the difference back to $f$) together stay small.",
    },
  },
  {
    id: "cor32", page: 3,
    lines: "Corollary 3.2. Infinitely differentiable functions are dense among integrable functions.",
    at: [[0.117,0.322,0.753,0.016]],
    answers: {
      define: "Title: Smooth functions are dense\n\nA set is dense in another when every member of the second can be approximated arbitrarily closely by members of the first, here measured by the size of the difference in integral. The corollary says that the infinitely differentiable functions, the ones with derivatives of every order, are dense among integrable functions, meaning any integrable $f$ can be approximated by a smooth one. This follows from Theorem 3.1: the averages $f \\ast \\varphi_\\varepsilon$ are smooth by Lemma 2.2, and the theorem shows $\\int |f \\ast \\varphi_\\varepsilon - f|$ tends to zero as $\\varepsilon$ shrinks, so for small $\\varepsilon$ the smooth average is as close to $f$ as we like. Here \"close\" means the integral of the absolute difference $|f \\ast \\varphi_\\varepsilon - f|$ is small, where $\\varphi_\\varepsilon$ is the narrow bump and $\\ast$ is convolution.",
      intuition: "Title: Smooth functions are dense\n\nEvery integrable function can be approximated as closely as we like by an infinitely differentiable one, and the averaging construction above is what makes this possible. Theorem 3.1 says the averages $f \\ast \\varphi_\\varepsilon$ get arbitrarily close to $f$ in the integral norm as $\\varepsilon$ shrinks, and Lemma 2.2 says each such average is already infinitely differentiable. So for any integrable $f$ and any tolerance, choosing $\\varepsilon$ small enough gives a smooth function within that tolerance, which is exactly what \"dense\" means here.",
    },
  },
  {
    id: "proof32", page: 3,
    lines: "Proof. By Lemma 2.2 each average is infinitely differentiable, and by Theorem 3.1 the averages come as close to f as we please.",
    at: [[0.117,0.353,0.766,0.016],[0.117,0.375,0.34,0.016]],
    answers: {
      why: "Title: Averages converge to the function\n\nThe step works because two facts combine: Lemma 2.2 says each averaged function $f \\ast \\varphi_\\varepsilon$ is infinitely differentiable, and Theorem 3.1 says that as $\\varepsilon$ shrinks, the integral of $|f \\ast \\varphi_\\varepsilon - f|$ goes to zero, so these smooth averages can be made arbitrarily close to $f$ in the integral sense. Put together, every integrable $f$ is approximated by smooth functions, which is exactly the density statement in Corollary 3.2. The proof needs no computation beyond citing these two results, because one gives smoothness for every width $\\varepsilon > 0$ and the other gives closeness once $\\varepsilon$ is small enough.",
      intuition: "Title: Smoothing gives approximation by smooth functions\n\nEach average $f \\ast \\varphi_\\varepsilon$ is smooth for a simple reason: the variable $x$ sits only inside the bump $\\varphi_\\varepsilon$, so every derivative lands on the bump, which is smooth, and the rough function $f$ is never differentiated. Theorem 3.1 says that as the width $\\varepsilon$ shrinks, the integral of $|f \\ast \\varphi_\\varepsilon - f|$ goes to zero, so the averages get as close to $f$ in this integral sense as you like. Putting the two together, for any tolerance you can pick a smooth function $f \\ast \\varphi_\\varepsilon$ within that tolerance of $f$, which is exactly why infinitely differentiable functions are dense among integrable ones.",
    },
  },
  {
    id: "two-things", page: 3,
    lines: "Two things did the work. Smoothness came entirely from the bump, as in Lemma 2.2, and cost nothing. Closeness came from the bump being narrow, as in Theorem 3.1, and needed the function to vary little over short distances, at least on average.",
    at: [[0.117,0.45,0.766,0.016],[0.117,0.472,0.766,0.016],[0.117,0.493,0.675,0.016]],
    answers: {
      intuition: "Title: Smoothing comes free, closeness needs narrowness\n\nSmoothness is a property the averaging creates on its own, because all the roughness of $f$ is left behind and the derivatives fall entirely on the bump $\\varphi_\\varepsilon$, which is infinitely differentiable (Lemma 2.2), so no assumption about $f$ is needed. Closeness is different: as $\\varepsilon$ shrinks, $f \\ast \\varphi_\\varepsilon$ only sees values of $f$ within distance $\\varepsilon$ of each point, so it matches $f$ well only if $f$ hardly changes over such short stretches, at least when measured as an average over the whole line, which is the sense in which Theorem 3.1 says $\\int |f \\ast \\varphi_\\varepsilon - f|$ goes to zero.",
    },
  },
  {
    id: "trade-off", page: 3,
    lines: "Making ε smaller keeps the average closer to f but lets its derivatives grow, since each derivative of φε carries another factor of 1/ε.",
    at: [[0.797,0.493,0.087,0.016],[0.117,0.513,0.766,0.016],[0.117,0.535,0.268,0.019]],
    answers: {
      why: "Title: Smaller bumps sharpen derivatives\n\nMaking ε smaller makes the bump narrower and taller, so the average tracks $f$ more closely, but differentiation acts on the bump rather than on $f$. Because $\\varphi_\\varepsilon(x) = \\varphi(x/\\varepsilon)/\\varepsilon$, the chain rule gives $\\frac{d^k}{dx^k}\\varphi_\\varepsilon(x) = \\varepsilon^{-k-1}\\varphi^{(k)}(x/\\varepsilon)$, so each extra derivative multiplies by another factor of $1/\\varepsilon$. Since $\\varphi^{(k)}$ is bounded for each $k$, the derivatives of $f \\ast \\varphi_\\varepsilon$ are bounded by constants times powers of $1/\\varepsilon$, which grow without limit as $\\varepsilon$ shrinks.",
      intuition: "Title: Smaller bumps sharpen derivatives\n\nMaking $\\varepsilon$ smaller tightens the bump's window, so the average tracks $f$ more closely, but the sharper window forces steeper slopes. Concretely, $\\varphi_\\varepsilon(x) = \\varphi(x/\\varepsilon)/\\varepsilon$ has its derivative $\\varphi_\\varepsilon'(x) = \\varphi'(x/\\varepsilon)/\\varepsilon^2$, so the chain rule brings in a factor $1/\\varepsilon$ with every differentiation. Taking $n$ derivatives therefore gives a factor of order $1/\\varepsilon^n$, which blows up as $\\varepsilon \\to 0$, even though the bump's shape is fixed and well behaved.",
    },
  },
];
