          <ResponsiveContainer width=\"100%\" height={300}>
            <BarChart data={data.filter(d => d['YoY_Growth_%'])}>
              <CartesianGrid strokeDasharray=\"3 3\" stroke=\"#e5e7eb\" />
              <XAxis dataKey=\"Year\" stroke=\"#6b7280\" />
              <YAxis stroke=\"#6b7280\" />
              <Tooltip 
                formatter={(value) => `${value.toFixed(2)}%`}
                contentStyle={{ background: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
              />
              <Bar dataKey=\"YoY_Growth_%\" fill=\"#764ba2\" name=\"YoY Growth (%)\" />
            </BarChart>
          </ResponsiveContainer>